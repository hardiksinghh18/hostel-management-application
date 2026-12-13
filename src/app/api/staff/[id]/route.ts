import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope, invalidateAuthCache } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const updateStaffSchema = z.object({
  isActive: z.boolean().optional(),
  role: z.enum(["ADMIN", "ACCOUNTANT", "MAINTENANCE"]).optional(),
  propertyId: z.string().nullable().optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);
    const { id } = await context.params;

    const target = await prisma.user.findUnique({ where: { id } });
    if (!target) throw new ApiError(404, "Staff user not found", "NOT_FOUND");
    assertOrgScope(user, target.organizationId);

    if (target.id === user.userId) {
      throw new ApiError(400, "Cannot modify your own active status or role", "SELF_MODIFY_DENIED");
    }

    if (target.role === "OWNER") {
      throw new ApiError(403, "Cannot modify organization owner", "FORBIDDEN");
    }

    const body = await req.json();
    const data = updateStaffSchema.parse(body);

    const updated = await prisma.$transaction(async (tx) => {
      const s = await tx.user.update({
        where: { id },
        data: {
          ...(data.isActive !== undefined ? { isActive: data.isActive } : {}),
          ...(data.role !== undefined ? { role: data.role } : {}),
          ...(data.propertyId !== undefined ? { propertyId: data.propertyId } : {}),
        },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          propertyId: true,
          isActive: true,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: data.isActive === false ? "STAFF_REVOKED" : "STAFF_UPDATED",
          entityType: "User",
          entityId: id,
          metadata: data,
        },
        tx
      );

      return s;
    });

    invalidateAuthCache(id);

    return NextResponse.json({ staff: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
