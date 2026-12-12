import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const createLeaveSchema = z.object({
  residentId: z.string().optional(),
  destination: z.string().trim().min(2).max(150),
  reason: z.string().trim().min(2).max(300),
  departureTime: z.string(),
  expectedReturn: z.string(),
  requiresGuardian: z.boolean().default(false),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "SECURITY", "RESIDENT", "GUARDIAN"]);

    let residentFilter: Record<string, unknown> = {};
    if (user.role === "RESIDENT") {
      const resident = await prisma.resident.findUnique({ where: { userId: user.userId } });
      if (!resident) return NextResponse.json({ passes: [] });
      residentFilter = { residentId: resident.id };
    } else if (user.role === "GUARDIAN") {
      const links = await prisma.guardianLink.findMany({
        where: { guardianUserId: user.userId, isRevoked: false },
        select: { residentId: true },
      });
      residentFilter = { residentId: { in: links.map((l) => l.residentId) } };
    }

    const passes = await prisma.leavePass.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : {}),
        ...residentFilter,
      },
      include: {
        resident: { select: { id: true, fullName: true, phone: true } },
        property: { select: { id: true, name: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ passes });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "RESIDENT"]);

    const body = await req.json();
    const data = createLeaveSchema.parse(body);

    let resident;
    if (user.role === "RESIDENT") {
      resident = await prisma.resident.findUnique({ where: { userId: user.userId } });
    } else {
      if (!data.residentId) throw new ApiError(400, "residentId is required", "VALIDATION_ERROR");
      resident = await prisma.resident.findUnique({ where: { id: data.residentId } });
    }

    if (!resident) throw new ApiError(404, "Resident not found", "NOT_FOUND");
    assertOrgScope(user, resident.organizationId);

    const dep = new Date(data.departureTime);
    const ret = new Date(data.expectedReturn);
    if (Number.isNaN(dep.getTime()) || Number.isNaN(ret.getTime()) || ret <= dep) {
      throw new ApiError(400, "Expected return must be after departure time", "INVALID_DATES");
    }

    const passCode = `GP-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

    const pass = await prisma.$transaction(async (tx) => {
      const created = await tx.leavePass.create({
        data: {
          organizationId: user.organizationId,
          propertyId: resident.propertyId,
          residentId: resident.id,
          destination: data.destination,
          reason: data.reason,
          departureTime: dep,
          expectedReturn: ret,
          expiresAt: new Date(dep.getTime() + 12 * 60 * 60 * 1000),
          passCode,
          requiresGuardian: data.requiresGuardian,
          status: data.requiresGuardian ? "PENDING_GUARDIAN" : "PENDING_WARDEN",
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "LEAVE_REQUESTED",
          entityType: "LeavePass",
          entityId: created.id,
          metadata: { passCode, requiresGuardian: data.requiresGuardian },
        },
        tx
      );

      return created;
    });

    return NextResponse.json({ pass }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
