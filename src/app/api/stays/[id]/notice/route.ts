import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const noticeSchema = z.object({
  expectedExitDate: z.string().optional(),
});

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "RESIDENT"]);
    const { id } = await context.params;

    const body = await req.json().catch(() => ({}));
    const data = noticeSchema.parse(body);

    const stay = await prisma.stayAllocation.findUnique({
      where: { id },
      include: { resident: { select: { userId: true } } },
    });
    if (!stay) throw new ApiError(404, "Stay not found", "NOT_FOUND");
    assertOrgScope(user, stay.organizationId);

    if (user.role === "RESIDENT" && stay.resident.userId !== user.userId) {
      throw new ApiError(403, "Cannot give notice for another resident", "FORBIDDEN");
    }
    if (stay.status !== "ACTIVE") {
      throw new ApiError(409, "Notice can only be recorded on active stays", "INVALID_STAY_STATE");
    }

    const now = new Date();
    const updated = await prisma.$transaction(async (tx) => {
      const s = await tx.stayAllocation.update({
        where: { id },
        data: {
          noticeDate: now,
          expectedExitDate: data.expectedExitDate ? new Date(data.expectedExitDate) : null,
        },
      });
      await tx.resident.update({
        where: { id: stay.residentId },
        data: { status: "NOTICE" },
      });
      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "NOTICE_RECORDED",
          entityType: "StayAllocation",
          entityId: id,
        },
        tx
      );
      return s;
    });

    return NextResponse.json({ stay: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
