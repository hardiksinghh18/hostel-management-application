import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";

const assetSchema = z.object({
  propertyId: z.string().min(1),
  roomId: z.string().optional(),
  assetTag: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(100),
  category: z.string().trim().min(2).max(50),
  quantity: z.coerce.number().int().min(0).default(1),
  minStock: z.coerce.number().int().min(0).default(0),
});

const patchAssetSchema = z.object({
  id: z.string().min(1),
  condition: z.enum(["GOOD", "NEEDS_REPAIR", "RETIRED"]).optional(),
  quantity: z.coerce.number().int().min(0).optional(),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "MAINTENANCE", "HOUSEKEEPING"]);

    const assets = await prisma.assetItem.findMany({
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

    return NextResponse.json({ assets });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "MAINTENANCE"]);

    const body = await req.json();
    const data = assetSchema.parse(body);

    const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);

    const asset = await prisma.assetItem.create({
      data: {
        organizationId: user.organizationId,
        propertyId: data.propertyId,
        roomId: data.roomId || null,
        assetTag: data.assetTag,
        name: data.name,
        category: data.category,
        quantity: data.quantity,
        minStock: data.minStock,
      },
    });

    return NextResponse.json({ asset }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "MAINTENANCE"]);

    const body = await req.json();
    const data = patchAssetSchema.parse(body);

    const existing = await prisma.assetItem.findUnique({ where: { id: data.id } });
    if (!existing) throw new ApiError(404, "Asset not found", "NOT_FOUND");
    assertOrgScope(user, existing.organizationId);

    const asset = await prisma.assetItem.update({
      where: { id: data.id },
      data: {
        ...(data.condition ? { condition: data.condition } : {}),
        ...(data.quantity !== undefined ? { quantity: data.quantity } : {}),
      },
    });

    return NextResponse.json({ asset });
  } catch (err) {
    return handleApiError(err);
  }
}
