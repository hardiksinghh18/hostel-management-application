import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

export interface AllocateBedInput {
  organizationId: string;
  actorId: string;
  residentId: string;
  bedId: string;
  checkInDate?: Date;
  monthlyRentPaise?: number;
  depositPaise?: number;
}

/**
 * Atomically allocates a VACANT bed to a resident.
 * Uses an atomic conditional update on Bed (status = VACANT -> OCCUPIED)
 * backed by PostgreSQL partial unique indexes on StayAllocation.
 */
export async function allocateBed(input: AllocateBedInput) {
  return prisma.$transaction(async (tx) => {
    const resident = await tx.resident.findUnique({
      where: { id: input.residentId },
    });
    if (!resident || resident.organizationId !== input.organizationId) {
      throw new ApiError(404, "Resident not found in this organization", "NOT_FOUND");
    }

    const existingActiveStay = await tx.stayAllocation.findFirst({
      where: {
        residentId: resident.id,
        status: { in: ["ACTIVE", "RESERVED"] },
      },
    });
    if (existingActiveStay) {
      throw new ApiError(
        409,
        "Resident already has an active or reserved bed allocation",
        "RESIDENT_ALREADY_ALLOCATED"
      );
    }

    const bed = await tx.bed.findUnique({
      where: { id: input.bedId },
      include: { property: { select: { organizationId: true } } },
    });
    if (!bed || bed.property.organizationId !== input.organizationId) {
      throw new ApiError(404, "Bed not found in this organization", "NOT_FOUND");
    }

    if (bed.status === "MAINTENANCE") {
      throw new ApiError(409, "Cannot allocate a bed under maintenance", "BED_MAINTENANCE");
    }

    // Atomic compare-and-swap: only succeeds if bed is currently VACANT
    const claimed = await tx.bed.updateMany({
      where: { id: bed.id, status: "VACANT" },
      data: { status: "OCCUPIED" },
    });

    if (claimed.count === 0) {
      throw new ApiError(
        409,
        "Bed is no longer vacant (concurrent allocation or non-vacant state)",
        "BED_CONFLICT"
      );
    }

    const monthlyRentPaise = input.monthlyRentPaise ?? bed.monthlyRentPaise;
    const depositPaise = input.depositPaise ?? bed.depositPaise;

    const stay = await tx.stayAllocation.create({
      data: {
        organizationId: input.organizationId,
        propertyId: bed.propertyId,
        residentId: resident.id,
        bedId: bed.id,
        status: "ACTIVE",
        monthlyRentPaise,
        depositPaise,
        checkInDate: input.checkInDate ?? new Date(),
      },
    });

    await tx.resident.update({
      where: { id: resident.id },
      data: {
        propertyId: bed.propertyId,
        status: "ACTIVE",
      },
    });

    if (depositPaise > 0) {
      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: bed.propertyId,
          residentId: resident.id,
          stayId: stay.id,
          entryType: "DEPOSIT_HELD",
          direction: "CREDIT",
          amountPaise: depositPaise,
          description: `Security deposit held for bed ${bed.bedCode}`,
          referenceId: stay.id,
          createdById: input.actorId,
        },
      });
    }

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "BED_ALLOCATED",
        entityType: "StayAllocation",
        entityId: stay.id,
        metadata: {
          residentId: resident.id,
          bedId: bed.id,
          bedCode: bed.bedCode,
          monthlyRentPaise,
          depositPaise,
        },
      },
      tx
    );

    return stay;
  });
}

export interface TransferBedInput {
  organizationId: string;
  actorId: string;
  stayId: string;
  targetBedId: string;
  reason: string;
}

/**
 * Atomically transfers a resident from their current active bed to a new VACANT bed.
 * If the target bed cannot be claimed, the transaction rolls back and preserves the old stay.
 */
export async function transferBed(input: TransferBedInput) {
  return prisma.$transaction(async (tx) => {
    const currentStay = await tx.stayAllocation.findUnique({
      where: { id: input.stayId },
      include: { bed: true },
    });

    if (!currentStay || currentStay.organizationId !== input.organizationId) {
      throw new ApiError(404, "Active stay not found", "NOT_FOUND");
    }

    if (currentStay.status !== "ACTIVE") {
      throw new ApiError(409, "Only active stays can be transferred", "INVALID_STAY_STATE");
    }

    if (currentStay.bedId === input.targetBedId) {
      throw new ApiError(400, "Target bed is the same as current bed", "SAME_BED");
    }

    const targetBed = await tx.bed.findUnique({
      where: { id: input.targetBedId },
      include: { property: { select: { organizationId: true } } },
    });

    if (!targetBed || targetBed.property.organizationId !== input.organizationId) {
      throw new ApiError(404, "Target bed not found", "NOT_FOUND");
    }

    if (targetBed.status === "MAINTENANCE") {
      throw new ApiError(409, "Target bed is under maintenance", "BED_MAINTENANCE");
    }

    const claimed = await tx.bed.updateMany({
      where: { id: targetBed.id, status: "VACANT" },
      data: { status: "OCCUPIED" },
    });

    if (claimed.count === 0) {
      throw new ApiError(409, "Target bed is not vacant", "BED_CONFLICT");
    }

    const now = new Date();

    // Close old stay & mark old bed as CLEANING for turnover
    await tx.stayAllocation.update({
      where: { id: currentStay.id },
      data: {
        status: "CLOSED",
        actualExitDate: now,
        transferReason: input.reason,
      },
    });

    await tx.bed.update({
      where: { id: currentStay.bedId },
      data: { status: "CLEANING" },
    });

    // Open new stay preserving deposit held
    const newStay = await tx.stayAllocation.create({
      data: {
        organizationId: input.organizationId,
        propertyId: targetBed.propertyId,
        residentId: currentStay.residentId,
        bedId: targetBed.id,
        status: "ACTIVE",
        monthlyRentPaise: targetBed.monthlyRentPaise,
        depositPaise: currentStay.depositPaise,
        checkInDate: now,
        transferReason: input.reason,
      },
    });

    await tx.resident.update({
      where: { id: currentStay.residentId },
      data: { propertyId: targetBed.propertyId },
    });

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "BED_TRANSFERRED",
        entityType: "StayAllocation",
        entityId: newStay.id,
        metadata: {
          previousStayId: currentStay.id,
          fromBed: currentStay.bed.bedCode,
          toBed: targetBed.bedCode,
          reason: input.reason,
        },
      },
      tx
    );

    return newStay;
  });
}
