import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";
import type { AttendanceStatus } from "@prisma/client";

export interface MarkAttendanceInput {
  organizationId: string;
  actorId: string;
  propertyId: string;
  residentId: string;
  sessionDate: string; // YYYY-MM-DD
  sessionType: "MORNING" | "EVENING";
  status: AttendanceStatus;
  correctionReason?: string;
}

export async function markAttendance(input: MarkAttendanceInput) {
  return prisma.$transaction(async (tx) => {
    const resident = await tx.resident.findUnique({ where: { id: input.residentId } });
    if (!resident || resident.organizationId !== input.organizationId) {
      throw new ApiError(404, "Resident not found", "NOT_FOUND");
    }

    const existing = await tx.attendanceRecord.findUnique({
      where: {
        residentId_sessionDate_sessionType: {
          residentId: input.residentId,
          sessionDate: input.sessionDate,
          sessionType: input.sessionType,
        },
      },
    });

    const record = await tx.attendanceRecord.upsert({
      where: {
        residentId_sessionDate_sessionType: {
          residentId: input.residentId,
          sessionDate: input.sessionDate,
          sessionType: input.sessionType,
        },
      },
      update: {
        status: input.status,
        correctionReason: input.correctionReason ?? existing?.correctionReason,
        markedById: input.actorId,
      },
      create: {
        organizationId: input.organizationId,
        propertyId: input.propertyId,
        residentId: input.residentId,
        sessionDate: input.sessionDate,
        sessionType: input.sessionType,
        status: input.status,
        correctionReason: input.correctionReason,
        markedById: input.actorId,
      },
    });

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: existing ? "ATTENDANCE_CORRECTED" : "ATTENDANCE_MARKED",
        entityType: "AttendanceRecord",
        entityId: record.id,
        metadata: {
          residentId: input.residentId,
          sessionDate: input.sessionDate,
          status: input.status,
          correctionReason: input.correctionReason,
        },
      },
      tx
    );

    return record;
  });
}

/**
 * FR-18: Approved leave is NOT unexplained absence.
 * Returns residents marked ABSENT who do NOT have an active/approved LeavePass for that date.
 */
export async function getUnexplainedAbsences(
  organizationId: string,
  propertyId: string,
  sessionDate: string
) {
  const absentRecords = await prisma.attendanceRecord.findMany({
    where: {
      organizationId,
      propertyId,
      sessionDate,
      status: "ABSENT",
    },
    include: {
      resident: { select: { id: true, fullName: true, phone: true } },
    },
  });

  if (absentRecords.length === 0) return [];

  const dayStart = new Date(`${sessionDate}T00:00:00.000Z`);
  const dayEnd = new Date(`${sessionDate}T23:59:59.999Z`);

  const approvedLeaves = await prisma.leavePass.findMany({
    where: {
      organizationId,
      residentId: { in: absentRecords.map((r) => r.residentId) },
      status: { in: ["APPROVED", "EXITED"] },
      departureTime: { lte: dayEnd },
      expectedReturn: { gte: dayStart },
    },
    select: { residentId: true },
  });

  const onLeaveSet = new Set(approvedLeaves.map((l) => l.residentId));
  return absentRecords.filter((r) => !onLeaveSet.has(r.residentId));
}

export interface VerifyGatePassInput {
  organizationId: string;
  actorId: string;
  passCode: string;
  action: "EXIT" | "RETURN";
}

/**
 * FR-19: Single-use exit & return gate verification.
 * Rejects expired, revoked, rejected, or already-used passes.
 */
export async function verifyGatePass(input: VerifyGatePassInput) {
  return prisma.$transaction(async (tx) => {
    const pass = await tx.leavePass.findUnique({
      where: { passCode: input.passCode.trim().toUpperCase() },
      include: { resident: { select: { id: true, fullName: true, phone: true } } },
    });

    if (!pass || pass.organizationId !== input.organizationId) {
      throw new ApiError(404, "Gate pass not found", "NOT_FOUND");
    }

    if (pass.status === "REVOKED" || pass.status === "REJECTED") {
      throw new ApiError(409, `Gate pass is ${pass.status.toLowerCase()}`, "PASS_INVALID");
    }

    const now = new Date();
    if (input.action === "EXIT") {
      if (pass.status !== "APPROVED") {
        throw new ApiError(
          409,
          `Cannot exit: pass status is ${pass.status} (must be APPROVED and single-use)`,
          "PASS_NOT_APPROVED"
        );
      }
      if (now > pass.expiresAt) {
        await tx.leavePass.update({ where: { id: pass.id }, data: { status: "EXPIRED" } });
        throw new ApiError(409, "Gate pass has expired", "PASS_EXPIRED");
      }

      const updated = await tx.leavePass.update({
        where: { id: pass.id },
        data: { status: "EXITED", actualExitAt: now },
        include: { resident: { select: { id: true, fullName: true } } },
      });

      await recordAuditLog(
        {
          organizationId: input.organizationId,
          actorId: input.actorId,
          action: "GATE_EXIT_LOGGED",
          entityType: "LeavePass",
          entityId: pass.id,
          metadata: { passCode: pass.passCode, residentId: pass.residentId },
        },
        tx
      );

      return { pass: updated, overdue: false };
    }

    // RETURN
    if (pass.status !== "EXITED") {
      throw new ApiError(
        409,
        `Cannot log return: pass status is ${pass.status} (must be EXITED)`,
        "PASS_NOT_EXITED"
      );
    }

    const overdue = now > pass.expectedReturn;
    const updated = await tx.leavePass.update({
      where: { id: pass.id },
      data: { status: "RETURNED", actualReturnAt: now },
      include: { resident: { select: { id: true, fullName: true } } },
    });

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "GATE_RETURN_LOGGED",
        entityType: "LeavePass",
        entityId: pass.id,
        metadata: { passCode: pass.passCode, overdue },
      },
      tx
    );

    return { pass: updated, overdue };
  });
}
