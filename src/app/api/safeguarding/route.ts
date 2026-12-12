import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

const createIncidentSchema = z.object({
  propertyId: z.string().min(1),
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().min(5).max(1000),
  severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]).default("MEDIUM"),
  isConfidential: z.boolean().default(true),
});

const patchIncidentSchema = z.object({
  id: z.string().min(1),
  status: z.enum(["OPEN", "ACKNOWLEDGED", "RESOLVED"]),
  resolutionNote: z.string().max(500).optional(),
});

/**
 * FR-21: Safeguarding & Emergency Incidents.
 * Confidential cases are strictly hidden from ordinary staff (MAINTENANCE, MESS_STAFF, SECURITY, etc.).
 */
export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "SAFEGUARDING"]);

    const canViewConfidential = ["SAFEGUARDING", "WARDEN", "ADMIN"].includes(user.role);

    const incidents = await prisma.safeguardingIncident.findMany({
      where: {
        organizationId: user.organizationId,
        ...(canViewConfidential ? {} : { isConfidential: false }),
      },
      include: { property: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ incidents });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "SAFEGUARDING", "RESIDENT"]);

    const body = await req.json();
    const data = createIncidentSchema.parse(body);

    const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);

    const incident = await prisma.$transaction(async (tx) => {
      const inc = await tx.safeguardingIncident.create({
        data: {
          organizationId: user.organizationId,
          propertyId: data.propertyId,
          title: data.title,
          description: data.description,
          severity: data.severity,
          isConfidential: data.isConfidential,
          reportedById: user.userId,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "SAFEGUARDING_INCIDENT_REPORTED",
          entityType: "SafeguardingIncident",
          entityId: inc.id,
          metadata: { severity: inc.severity, isConfidential: inc.isConfidential },
        },
        tx
      );

      return inc;
    });

    return NextResponse.json({ incident }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["SAFEGUARDING", "WARDEN", "ADMIN"]);

    const body = await req.json();
    const data = patchIncidentSchema.parse(body);

    const existing = await prisma.safeguardingIncident.findUnique({ where: { id: data.id } });
    if (!existing) throw new ApiError(404, "Incident not found", "NOT_FOUND");
    assertOrgScope(user, existing.organizationId);

    const incident = await prisma.safeguardingIncident.update({
      where: { id: data.id },
      data: {
        status: data.status,
        acknowledgedBy: user.userId,
        ...(data.resolutionNote !== undefined ? { resolutionNote: data.resolutionNote } : {}),
      },
    });

    return NextResponse.json({ incident });
  } catch (err) {
    return handleApiError(err);
  }
}
