import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const healthSchema = z.object({
  residentId: z.string().min(1),
  bloodGroup: z.string().max(10).optional(),
  allergies: z.string().max(300).optional(),
  emergencyInstructions: z.string().max(500).optional(),
  restrictedNotes: z.string().max(500).optional(),
});

/**
 * FR-29: Health & Welfare Records.
 * Strictly need-to-know access (SAFEGUARDING, WARDEN, ADMIN only; ordinary staff & ungranted roles denied).
 */
export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["SAFEGUARDING", "WARDEN", "ADMIN"]);

    const records = await prisma.healthRecord.findMany({
      where: { organizationId: user.organizationId },
      include: { resident: { select: { id: true, fullName: true, phone: true } } },
      orderBy: { updatedAt: "desc" },
    });

    return NextResponse.json({ records });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["SAFEGUARDING", "WARDEN", "ADMIN"]);

    const body = await req.json();
    const data = healthSchema.parse(body);

    const resident = await prisma.resident.findUnique({ where: { id: data.residentId } });
    if (!resident) throw new ApiError(404, "Resident not found", "NOT_FOUND");
    assertOrgScope(user, resident.organizationId);

    const record = await prisma.$transaction(async (tx) => {
      const rec = await tx.healthRecord.upsert({
        where: { residentId: data.residentId },
        update: {
          bloodGroup: data.bloodGroup,
          allergies: data.allergies,
          emergencyInstructions: data.emergencyInstructions,
          restrictedNotes: data.restrictedNotes,
          updatedById: user.userId,
        },
        create: {
          organizationId: user.organizationId,
          residentId: data.residentId,
          bloodGroup: data.bloodGroup,
          allergies: data.allergies,
          emergencyInstructions: data.emergencyInstructions,
          restrictedNotes: data.restrictedNotes,
          updatedById: user.userId,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "HEALTH_RECORD_UPDATED",
          entityType: "HealthRecord",
          entityId: rec.id,
          metadata: { residentId: data.residentId },
        },
        tx
      );

      return rec;
    });

    return NextResponse.json({ record }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
