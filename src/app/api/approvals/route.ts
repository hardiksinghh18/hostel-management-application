import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";
import { finalizeDepositRefund } from "@/lib/services/billing";

const createApprovalSchema = z.object({
  requestType: z.enum(["REFUND", "DISCOUNT", "LEDGER_ADJUSTMENT"]),
  entityId: z.string().min(1).default("MANUAL"),
  amountPaise: z.coerce.number().int().positive(),
  reason: z.string().trim().min(3).max(300),
});

const decideApprovalSchema = z.object({
  id: z.string().min(1),
  decision: z.enum(["APPROVED", "REJECTED"]),
  decisionNote: z.string().max(250).optional(),
});

/**
 * FR-32: Maker-Checker Approvals.
 * Enforces separation of duties: requester CANNOT approve their own restricted transaction.
 */
export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const requests = await prisma.approvalRequest.findMany({
      where: { organizationId: user.organizationId },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ requests });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const body = await req.json();
    const data = createApprovalSchema.parse(body);

    const request = await prisma.$transaction(async (tx) => {
      const r = await tx.approvalRequest.create({
        data: {
          organizationId: user.organizationId,
          requestType: data.requestType,
          entityId: data.entityId,
          amountPaise: data.amountPaise,
          reason: data.reason,
          requestedById: user.userId,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "APPROVAL_REQUESTED",
          entityType: "ApprovalRequest",
          entityId: r.id,
          metadata: { requestType: r.requestType, amountPaise: r.amountPaise },
        },
        tx
      );

      return r;
    });

    return NextResponse.json({ request }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT"]);

    const body = await req.json();
    const data = decideApprovalSchema.parse(body);

    const existing = await prisma.approvalRequest.findUnique({ where: { id: data.id } });
    if (!existing) throw new ApiError(404, "Approval request not found", "NOT_FOUND");
    assertOrgScope(user, existing.organizationId);

    if (existing.status !== "PENDING") {
      throw new ApiError(409, "Approval request already decided", "ALREADY_DECIDED");
    }

    if (existing.requestedById === user.userId) {
      throw new ApiError(
        403,
        "Maker-checker violation: requester cannot approve or reject their own transaction",
        "SELF_APPROVAL_DENIED"
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const r = await tx.approvalRequest.update({
        where: { id: data.id },
        data: {
          status: data.decision,
          approvedById: user.userId,
          decisionNote: data.decisionNote,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: `APPROVAL_${data.decision}`,
          entityType: "ApprovalRequest",
          entityId: r.id,
          metadata: { requestType: r.requestType, amountPaise: r.amountPaise },
        },
        tx
      );

      return r;
    });

    if (
      data.decision === "APPROVED" &&
      existing.requestType === "REFUND" &&
      existing.entityId !== "MANUAL"
    ) {
      await finalizeDepositRefund({
        organizationId: user.organizationId,
        settlementId: existing.entityId,
        approvedById: user.userId,
      });
    }

    return NextResponse.json({ request: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
