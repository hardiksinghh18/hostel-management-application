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

    // Mid-month prorated billing adjustment when rent changes on transfer
    if (targetBed.monthlyRentPaise !== currentStay.monthlyRentPaise) {
      const year = now.getUTCFullYear();
      const month = now.getUTCMonth();
      const totalDays = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
      const remainingDays = Math.max(1, totalDays - now.getUTCDate() + 1);
      const diffPaise = Math.round(
        ((targetBed.monthlyRentPaise - currentStay.monthlyRentPaise) * remainingDays) / totalDays
      );

      if (diffPaise > 0) {
        const billingPeriod = `${year}-${String(month + 1).padStart(2, "0")}`;
        const adjInv = await tx.invoice.create({
          data: {
            organizationId: input.organizationId,
            propertyId: targetBed.propertyId,
            residentId: currentStay.residentId,
            stayId: newStay.id,
            billingPeriod,
            dueDate: new Date(now.getTime() + 5 * 86400000),
            baseAmountPaise: diffPaise,
            prorationDays: remainingDays,
            totalDaysInMonth: totalDays,
            amountPaise: diffPaise,
            paidPaise: 0,
            status: "PENDING",
            idempotencyKey: `XFER:${newStay.id}`,
            description: `Mid-month transfer upgrade (${currentStay.bed.bedCode} → ${targetBed.bedCode}, ${remainingDays}/${totalDays}d)`,
          },
        });
        await tx.ledgerEntry.create({
          data: {
            organizationId: input.organizationId,
            propertyId: targetBed.propertyId,
            residentId: currentStay.residentId,
            stayId: newStay.id,
            entryType: "RENT_CHARGE",
            direction: "DEBIT",
            amountPaise: diffPaise,
            description: adjInv.description,
            referenceId: adjInv.id,
            createdById: input.actorId,
          },
        });
      } else if (diffPaise < 0) {
        const creditPaise = Math.abs(diffPaise);
        await tx.resident.update({
          where: { id: currentStay.residentId },
          data: { creditBalancePaise: { increment: creditPaise } },
        });
        await tx.ledgerEntry.create({
          data: {
            organizationId: input.organizationId,
            propertyId: targetBed.propertyId,
            residentId: currentStay.residentId,
            stayId: newStay.id,
            entryType: "ADJUSTMENT",
            direction: "CREDIT",
            amountPaise: creditPaise,
            description: `Mid-month transfer downgrade credit (${currentStay.bed.bedCode} → ${targetBed.bedCode}, ${remainingDays}/${totalDays}d)`,
            referenceId: newStay.id,
            createdById: input.actorId,
          },
        });
      }
    }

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

export interface ReserveBedInput {
  organizationId: string;
  actorId: string;
  residentId: string;
  bedId: string;
  holdHours?: number;
  monthlyRentPaise?: number;
  depositPaise?: number;
}

/**
 * Reserves a VACANT bed (Bed -> RESERVED, Stay -> RESERVED) with a hold expiry.
 * Reservation is NOT occupancy until explicit check-in.
 */
export async function reserveBed(input: ReserveBedInput) {
  const holdHours = input.holdHours ?? 48;
  return prisma.$transaction(async (tx) => {
    const resident = await tx.resident.findUnique({ where: { id: input.residentId } });
    if (!resident || resident.organizationId !== input.organizationId) {
      throw new ApiError(404, "Resident not found in this organization", "NOT_FOUND");
    }

    const existing = await tx.stayAllocation.findFirst({
      where: { residentId: resident.id, status: { in: ["ACTIVE", "RESERVED"] } },
    });
    if (existing) {
      throw new ApiError(409, "Resident already has an active or reserved bed", "RESIDENT_ALREADY_ALLOCATED");
    }

    const bed = await tx.bed.findUnique({
      where: { id: input.bedId },
      include: { property: { select: { organizationId: true } } },
    });
    if (!bed || bed.property.organizationId !== input.organizationId) {
      throw new ApiError(404, "Bed not found", "NOT_FOUND");
    }
    if (bed.status === "MAINTENANCE") {
      throw new ApiError(409, "Cannot reserve a bed under maintenance", "BED_MAINTENANCE");
    }

    const claimed = await tx.bed.updateMany({
      where: { id: bed.id, status: "VACANT" },
      data: { status: "RESERVED" },
    });
    if (claimed.count === 0) {
      throw new ApiError(409, "Bed is not vacant", "BED_CONFLICT");
    }

    const holdExpiresAt = new Date(Date.now() + holdHours * 60 * 60 * 1000);
    const stay = await tx.stayAllocation.create({
      data: {
        organizationId: input.organizationId,
        propertyId: bed.propertyId,
        residentId: resident.id,
        bedId: bed.id,
        status: "RESERVED",
        monthlyRentPaise: input.monthlyRentPaise ?? bed.monthlyRentPaise,
        depositPaise: input.depositPaise ?? bed.depositPaise,
        holdExpiresAt,
      },
    });

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "BED_RESERVED",
        entityType: "StayAllocation",
        entityId: stay.id,
        metadata: { residentId: resident.id, bedId: bed.id, holdExpiresAt: holdExpiresAt.toISOString() },
      },
      tx
    );

    return stay;
  });
}

/**
 * Explicit check-in step: transitions RESERVED stay & bed -> ACTIVE / OCCUPIED.
 * Automatically releases expired holds back to VACANT.
 */
export async function checkInReservation(input: {
  organizationId: string;
  actorId: string;
  stayId: string;
  checkInDate?: Date;
}) {
  const precheck = await prisma.stayAllocation.findUnique({
    where: { id: input.stayId },
    select: { id: true, organizationId: true, status: true, holdExpiresAt: true, bedId: true },
  });
  if (!precheck || precheck.organizationId !== input.organizationId) {
    throw new ApiError(404, "Reservation not found", "NOT_FOUND");
  }
  if (precheck.status !== "RESERVED") {
    throw new ApiError(409, "Only reserved stays can be checked in", "INVALID_STAY_STATE");
  }
  if (precheck.holdExpiresAt && precheck.holdExpiresAt < new Date()) {
    await prisma.$transaction(async (tx) => {
      await tx.stayAllocation.updateMany({
        where: { id: precheck.id, status: "RESERVED" },
        data: { status: "CANCELLED" },
      });
      await tx.bed.updateMany({
        where: { id: precheck.bedId, status: "RESERVED" },
        data: { status: "VACANT" },
      });
    });
    throw new ApiError(409, "Reservation hold has expired and bed was released", "HOLD_EXPIRED");
  }

  return prisma.$transaction(async (tx) => {
    const stay = await tx.stayAllocation.findUnique({
      where: { id: input.stayId },
      include: { bed: true },
    });
    if (!stay || stay.organizationId !== input.organizationId) {
      throw new ApiError(404, "Reservation not found", "NOT_FOUND");
    }
    if (stay.status !== "RESERVED") {
      throw new ApiError(409, "Only reserved stays can be checked in", "INVALID_STAY_STATE");
    }

    const now = new Date();

    const claimed = await tx.bed.updateMany({
      where: { id: stay.bedId, status: "RESERVED" },
      data: { status: "OCCUPIED" },
    });
    if (claimed.count === 0) {
      throw new ApiError(409, "Reserved bed is no longer in RESERVED state", "BED_CONFLICT");
    }

    const updatedStay = await tx.stayAllocation.update({
      where: { id: stay.id },
      data: {
        status: "ACTIVE",
        checkInDate: input.checkInDate ?? now,
        holdExpiresAt: null,
      },
    });

    await tx.resident.update({
      where: { id: stay.residentId },
      data: { propertyId: stay.propertyId, status: "ACTIVE" },
    });

    if (stay.depositPaise > 0) {
      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: stay.propertyId,
          residentId: stay.residentId,
          stayId: stay.id,
          entryType: "DEPOSIT_HELD",
          direction: "CREDIT",
          amountPaise: stay.depositPaise,
          description: `Security deposit held on check-in for bed ${stay.bed.bedCode}`,
          referenceId: stay.id,
          createdById: input.actorId,
        },
      });
    }

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "RESERVATION_CHECKED_IN",
        entityType: "StayAllocation",
        entityId: stay.id,
        metadata: { residentId: stay.residentId, bedCode: stay.bed.bedCode },
      },
      tx
    );

    return updatedStay;
  });
}

/**
 * Releases any RESERVED stays whose holdExpiresAt has passed.
 */
export async function releaseExpiredReservations(organizationId: string, actorId: string) {
  const now = new Date();
  const expired = await prisma.stayAllocation.findMany({
    where: {
      organizationId,
      status: "RESERVED",
      holdExpiresAt: { lt: now },
    },
    select: { id: true, bedId: true },
  });

  let releasedCount = 0;
  for (const s of expired) {
    await prisma.$transaction(async (tx) => {
      const updated = await tx.stayAllocation.updateMany({
        where: { id: s.id, status: "RESERVED" },
        data: { status: "CANCELLED" },
      });
      if (updated.count > 0) {
        await tx.bed.updateMany({
          where: { id: s.bedId, status: "RESERVED" },
          data: { status: "VACANT" },
        });
        await recordAuditLog(
          {
            organizationId,
            actorId,
            action: "RESERVATION_HOLD_EXPIRED",
            entityType: "StayAllocation",
            entityId: s.id,
          },
          tx
        );
        releasedCount++;
      }
    });
  }

  return { releasedCount };
}
