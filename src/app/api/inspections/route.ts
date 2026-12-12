import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";

const createInspectionSchema = z.object({
  propertyId: z.string().min(1),
  roomId: z.string().min(1),
  inspectionType: z.enum(["MOVE_IN", "MOVE_OUT", "ROUTINE"]).default("MOVE_OUT"),
  checklistSummary: z.string().trim().min(3).max(500),
  damageNotes: z.string().max(500).optional(),
  estimatedCostPaise: z.coerce.number().int().min(0).default(0),
});

const patchInspectionSchema = z.object({
  id: z.string().min(1),
  residentAcknowledged: z.boolean().optional(),
  disputed: z.boolean().optional(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "ACCOUNTANT"]);

    const inspections = await prisma.roomInspection.findMany({
      where: {
        organizationId: user.organizationId,
        ...(user.propertyId ? { propertyId: user.propertyId } : {}),
      },
      include: {
        property: { select: { name: true } },
        room: { select: { roomNumber: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    return NextResponse.json({ inspections });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN"]);

    const body = await req.json();
    const data = createInspectionSchema.parse(body);

    const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);

    const inspection = await prisma.roomInspection.create({
      data: {
        organizationId: user.organizationId,
        propertyId: data.propertyId,
        roomId: data.roomId,
        inspectionType: data.inspectionType,
        checklistSummary: data.checklistSummary,
        damageNotes: data.damageNotes,
        estimatedCostPaise: data.estimatedCostPaise,
        inspectedById: user.userId,
      },
    });

    return NextResponse.json({ inspection }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "RESIDENT"]);

    const body = await req.json();
    const data = patchInspectionSchema.parse(body);

    const existing = await prisma.roomInspection.findUnique({ where: { id: data.id } });
    if (!existing) throw new ApiError(404, "Inspection not found", "NOT_FOUND");
    assertOrgScope(user, existing.organizationId);

    const inspection = await prisma.roomInspection.update({
      where: { id: data.id },
      data: {
        ...(data.residentAcknowledged !== undefined
          ? { residentAcknowledged: data.residentAcknowledged }
          : {}),
        ...(data.disputed !== undefined ? { disputed: data.disputed } : {}),
      },
    });

    return NextResponse.json({ inspection });
  } catch (err) {
    return handleApiError(err);
  }
}
