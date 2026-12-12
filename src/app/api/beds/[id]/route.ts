import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope, assertPropertyScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const updateBedSchema = z.object({
  status: z.enum(["VACANT", "CLEANING", "MAINTENANCE"]).optional(),
  monthlyRentPaise: z.number().int().min(10000).optional(),
  depositPaise: z.number().int().min(0).optional(),
});

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "MAINTENANCE"]);
    const { id } = await context.params;

    const bed = await prisma.bed.findUnique({
      where: { id },
      include: {
        property: { select: { organizationId: true } },
        stays: { where: { status: { in: ["ACTIVE", "RESERVED"] } }, take: 1 },
      },
    });

    if (!bed) throw new ApiError(404, "Bed not found", "NOT_FOUND");
    assertOrgScope(user, bed.property.organizationId);
    assertPropertyScope(user, bed.propertyId);

    const body = await req.json();
    const data = updateBedSchema.parse(body);

    if (user.role === "MAINTENANCE" && (data.monthlyRentPaise !== undefined || data.depositPaise !== undefined)) {
      throw new ApiError(403, "Maintenance staff cannot modify bed pricing", "FORBIDDEN");
    }

    if (data.status && bed.stays.length > 0) {
      throw new ApiError(
        409,
        "Cannot manually change status of an occupied or reserved bed. Use checkout or transfer.",
        "BED_HAS_ACTIVE_STAY"
      );
    }

    const updated = await prisma.$transaction(async (tx) => {
      const b = await tx.bed.update({
        where: { id },
        data: {
          ...(data.status ? { status: data.status } : {}),
          ...(data.monthlyRentPaise !== undefined ? { monthlyRentPaise: data.monthlyRentPaise } : {}),
          ...(data.depositPaise !== undefined ? { depositPaise: data.depositPaise } : {}),
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "BED_UPDATED",
          entityType: "Bed",
          entityId: id,
          metadata: { previousStatus: bed.status, ...data },
        },
        tx
      );

      return b;
    });

    return NextResponse.json({ bed: updated });
  } catch (err) {
    return handleApiError(err);
  }
}
