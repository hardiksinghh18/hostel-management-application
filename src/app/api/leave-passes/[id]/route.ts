import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const decisionSchema = z.object({
  action: z.enum(["APPROVE", "REJECT", "REVOKE"]),
  reason: z.string().max(250).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "GUARDIAN"]);
    const { id } = await context.params;

    const pass = await prisma.leavePass.findUnique({ where: { id } });
    if (!pass) throw new ApiError(404, "Leave pass not found", "NOT_FOUND");
    assertOrgScope(user, pass.organizationId);

    const body = await req.json();
    const { action, reason } = decisionSchema.parse(body);

    if (user.role === "GUARDIAN") {
      const link = await prisma.guardianLink.findUnique({
        where: {
          guardianUserId_residentId: {
            guardianUserId: user.userId,
            residentId: pass.residentId,
          },
        },
      });
      if (!link || link.isRevoked || !link.canApproveLeave) {
        throw new ApiError(403, "Guardian link is revoked or unauthorized", "GUARDIAN_REVOKED");
      }
      if (pass.status !== "PENDING_GUARDIAN") {
        throw new ApiError(409, "Pass is not awaiting guardian approval", "INVALID_STATE");
      }

      const updated = await prisma.leavePass.update({
        where: { id },
        data:
          action === "APPROVE"
            ? { guardianApproved: true, status: "PENDING_WARDEN" }
            : { status: "REJECTED", rejectionReason: reason ?? "Rejected by guardian" },
      });
      return NextResponse.json({ pass: updated });
    }

    // OWNER / ADMIN / WARDEN
    if (action === "REVOKE") {
      const updated = await prisma.$transaction(async (tx) => {
        const p = await tx.leavePass.update({
          where: { id },
          data: { status: "REVOKED", rejectionReason: reason ?? "Revoked by warden" },
        });
        await recordAuditLog(
          {
            organizationId: user.organizationId,
            actorId: user.userId,
            action: "LEAVE_REVOKED",
            entityType: "LeavePass",
            entityId: id,
            metadata: { reason },
          },
          tx
        );
        return p;
      });
      return NextResponse.json({ pass: updated });
    }

    if (pass.requiresGuardian && !pass.guardianApproved && action === "APPROVE") {
      throw new ApiError(
        409,
        "Guardian approval is required before warden approval",
        "AWAITING_GUARDIAN"
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const p = await tx.leavePass.update({
        where: { id },
        data:
          action === "APPROVE"
            ? { status: "APPROVED", approvedById: user.userId }
            : { status: "REJECTED", rejectionReason: reason ?? "Rejected by warden" },
      });
      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: action === "APPROVE" ? "LEAVE_APPROVED" : "LEAVE_REJECTED",
          entityType: "LeavePass",
          entityId: id,
          metadata: { reason },
        },
        tx
      );
      return p;
    });

    return NextResponse.json({ pass: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
