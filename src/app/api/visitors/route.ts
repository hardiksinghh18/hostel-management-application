import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope, assertPropertyScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const createVisitorSchema = z.object({
  propertyId: z.string().min(1),
  residentId: z.string().optional(),
  visitorName: z.string().trim().min(2).max(100),
  visitorPhone: z.string().trim().min(8).max(20),
  purpose: z.string().trim().min(2).max(200),
  status: z.enum(["EXPECTED", "CHECKED_IN", "DENIED"]).default("CHECKED_IN"),
  denialReason: z.string().max(200).optional(),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "SECURITY"]);

    const { searchParams } = new URL(req.url);
    const openOnly = searchParams.get("openOnly") === "true";

    const visitors = await prisma.visitorLog.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : {}),
        ...(openOnly ? { status: "CHECKED_IN" } : {}),
      },
      include: {
        property: { select: { name: true } },
        resident: { select: { fullName: true } },
      },
      orderBy: { createdAt: "desc" },
      take: 100,
    });

    return NextResponse.json({ visitors });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "SECURITY"]);

    const body = await req.json();
    const data = createVisitorSchema.parse(body);

    const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);
    assertPropertyScope(user, prop.id);

    const visitor = await prisma.$transaction(async (tx) => {
      const v = await tx.visitorLog.create({
        data: {
          organizationId: user.organizationId,
          propertyId: data.propertyId,
          residentId: data.residentId ?? null,
          visitorName: data.visitorName,
          visitorPhone: data.visitorPhone,
          purpose: data.purpose,
          status: data.status,
          denialReason: data.status === "DENIED" ? data.denialReason ?? "Denied at gate" : null,
          entryAt: data.status === "CHECKED_IN" ? new Date() : null,
          loggedById: user.userId,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: data.status === "DENIED" ? "VISITOR_DENIED" : "VISITOR_LOGGED",
          entityType: "VisitorLog",
          entityId: v.id,
          metadata: { visitorName: v.visitorName, status: v.status },
        },
        tx
      );

      return v;
    });

    return NextResponse.json({ visitor }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
