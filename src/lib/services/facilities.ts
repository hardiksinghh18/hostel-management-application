import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

export interface RecordUtilityInput {
  organizationId: string;
  actorId: string;
  propertyId: string;
  roomId: string;
  utilityType: string;
  billingPeriod: string;
  previousReading: number;
  currentReading: number;
  ratePerUnitPaise: number;
  isMeterReset: boolean;
}

/**
 * FR-24: Records room utility meter reading, rejects negative consumption unless
 * isMeterReset=true, and splits the charge across active occupants in the room.
 */
export async function recordUtilityReadingAndSplit(input: RecordUtilityInput) {
  if (!input.isMeterReset && input.currentReading < input.previousReading) {
    throw new ApiError(
      400,
      "Current reading cannot be less than previous reading unless meter reset is documented",
      "NEGATIVE_METER_READING"
    );
  }

  const units = input.isMeterReset
    ? input.currentReading
    : input.currentReading - input.previousReading;
  const totalAmountPaise = units * input.ratePerUnitPaise;

  return prisma.$transaction(async (tx) => {
    const room = await tx.room.findUnique({
      where: { id: input.roomId },
      include: { property: { select: { organizationId: true } } },
    });
    if (!room || room.property.organizationId !== input.organizationId) {
      throw new ApiError(404, "Room not found", "NOT_FOUND");
    }

    const activeStays = await tx.stayAllocation.findMany({
      where: {
        organizationId: input.organizationId,
        status: "ACTIVE",
        bed: { roomId: input.roomId },
      },
    });

    const splitCount = Math.max(1, activeStays.length);
    const perResidentPaise = Math.round(totalAmountPaise / splitCount);

    const reading = await tx.utilityMeterReading.create({
      data: {
        organizationId: input.organizationId,
        propertyId: input.propertyId,
        roomId: input.roomId,
        utilityType: input.utilityType,
        billingPeriod: input.billingPeriod,
        previousReading: input.previousReading,
        currentReading: input.currentReading,
        ratePerUnitPaise: input.ratePerUnitPaise,
        isMeterReset: input.isMeterReset,
        totalAmountPaise,
        splitCount,
        recordedById: input.actorId,
      },
    });

    if (totalAmountPaise > 0 && activeStays.length > 0) {
      for (const stay of activeStays) {
        await tx.ledgerEntry.create({
          data: {
            organizationId: input.organizationId,
            propertyId: input.propertyId,
            residentId: stay.residentId,
            stayId: stay.id,
            entryType: "EXTRA_CHARGE",
            direction: "DEBIT",
            amountPaise: perResidentPaise,
            description: `${input.utilityType} split (${input.billingPeriod}, Room ${room.roomNumber}, ${units} units ÷ ${splitCount})`,
            referenceId: reading.id,
            createdById: input.actorId,
          },
        });
      }
    }

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "UTILITY_BILLED",
        entityType: "UtilityMeterReading",
        entityId: reading.id,
        metadata: {
          roomNumber: room.roomNumber,
          units,
          totalAmountPaise,
          splitCount,
          perResidentPaise,
        },
      },
      tx
    );

    return { reading, perResidentPaise, chargedResidents: activeStays.length };
  });
}

/**
 * FR-26: Completes a housekeeping task and releases any CLEANING bed back to VACANT.
 */
export async function completeHousekeepingTask(
  organizationId: string,
  actorId: string,
  taskId: string
) {
  return prisma.$transaction(async (tx) => {
    const task = await tx.housekeepingTask.findUnique({ where: { id: taskId } });
    if (!task || task.organizationId !== organizationId) {
      throw new ApiError(404, "Housekeeping task not found", "NOT_FOUND");
    }

    const updated = await tx.housekeepingTask.update({
      where: { id: taskId },
      data: { status: "COMPLETED", completedAt: new Date() },
    });

    let releasedBedId: string | null = null;
    if (task.bedId) {
      const released = await tx.bed.updateMany({
        where: { id: task.bedId, status: "CLEANING" },
        data: { status: "VACANT" },
      });
      if (released.count > 0) {
        releasedBedId = task.bedId;
      }
    }

    await recordAuditLog(
      {
        organizationId,
        actorId,
        action: "HOUSEKEEPING_COMPLETED",
        entityType: "HousekeepingTask",
        entityId: taskId,
        metadata: { releasedBedId },
      },
      tx
    );

    return { task: updated, releasedBedId };
  });
}
