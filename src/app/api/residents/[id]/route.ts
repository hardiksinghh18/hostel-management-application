import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope, assertPropertyScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const updateResidentSchema = z.object({
  fullName: z.string().trim().min(2).max(100).optional(),
  phone: z.string().trim().min(8).max(20).optional(),
  email: z.string().trim().email().nullable().optional().or(z.literal("")),
  emergencyContactName: z.string().trim().min(2).max(100).optional(),
  emergencyContactPhone: z.string().trim().min(8).max(20).optional(),
  idDocType: z.string().trim().max(40).nullable().optional(),
  idDocNumberMasked: z.string().trim().max(30).nullable().optional(),
  kycStatus: z.enum(["PENDING", "VERIFIED", "REJECTED"]).optional(),
  agreementSigned: z.boolean().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);
    const { id } = await context.params;

    const existing = await prisma.resident.findUnique({ where: { id } });
    if (!existing) throw new ApiError(404, "Resident not found", "NOT_FOUND");
    assertOrgScope(user, existing.organizationId);
    assertPropertyScope(user, existing.propertyId);

    const body = await req.json();
    const data = updateResidentSchema.parse(body);

    const updated = await prisma.$transaction(async (tx) => {
      const resident = await tx.resident.update({
        where: { id },
        data: {
          ...(data.fullName !== undefined ? { fullName: data.fullName } : {}),
          ...(data.phone !== undefined ? { phone: data.phone } : {}),
          ...(data.email !== undefined ? { email: data.email || null } : {}),
          ...(data.emergencyContactName !== undefined
            ? { emergencyContactName: data.emergencyContactName }
            : {}),
          ...(data.emergencyContactPhone !== undefined
            ? { emergencyContactPhone: data.emergencyContactPhone }
            : {}),
          ...(data.idDocType !== undefined ? { idDocType: data.idDocType || null } : {}),
          ...(data.idDocNumberMasked !== undefined
            ? { idDocNumberMasked: data.idDocNumberMasked || null }
            : {}),
          ...(data.kycStatus !== undefined ? { kycStatus: data.kycStatus } : {}),
          ...(data.agreementSigned !== undefined
            ? { agreementSigned: data.agreementSigned }
            : {}),
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "RESIDENT_UPDATED",
          entityType: "Resident",
          entityId: id,
          metadata: {
            previousKycStatus: existing.kycStatus,
            newKycStatus: resident.kycStatus,
            updatedFields: Object.keys(data),
          },
        },
        tx
      );

      return resident;
    });

    return NextResponse.json({ resident: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
