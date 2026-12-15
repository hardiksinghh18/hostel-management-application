import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";
import { assertPropertyQuota } from "@/lib/subscription";

const createPropertySchema = z.object({
  name: z.string().min(2).max(100),
  address: z.string().min(3).max(200),
  city: z.string().min(2).max(80),
  totalFloors: z.number().int().min(1).max(50).default(1),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, [
      "OWNER",
      "ADMIN",
      "ACCOUNTANT",
      "MAINTENANCE",
      "WARDEN",
      "SECURITY",
      "SAFEGUARDING",
      "MESS_STAFF",
      "HOUSEKEEPING",
    ]);

    const properties = await prisma.property.findMany({
      where: {
        organizationId: user.organizationId,
        isArchived: false,
        ...(user.propertyId ? { id: user.propertyId } : {}),
      },
      include: {
        beds: {
          select: { id: true, status: true },
        },
        _count: {
          select: { rooms: true },
        },
      },
      orderBy: { createdAt: "asc" },
    });

    const formatted = properties.map((p) => {
      const counts = {
        VACANT: 0,
        RESERVED: 0,
        OCCUPIED: 0,
        CLEANING: 0,
        MAINTENANCE: 0,
      };
      for (const b of p.beds) {
        counts[b.status]++;
      }
      const physicalCapacity = p.beds.length;
      const sellableCapacity = physicalCapacity - counts.MAINTENANCE;

      return {
        id: p.id,
        name: p.name,
        address: p.address,
        city: p.city,
        totalFloors: p.totalFloors,
        roomCount: p._count.rooms,
        physicalCapacity,
        sellableCapacity,
        counts,
        createdAt: p.createdAt,
      };
    });

    return NextResponse.json({ properties: formatted });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);

    const body = await req.json();
    const data = createPropertySchema.parse(body);

    await assertPropertyQuota(user.organizationId);

    const property = await prisma.$transaction(async (tx) => {
      const prop = await tx.property.create({
        data: {
          organizationId: user.organizationId,
          name: data.name,
          address: data.address,
          city: data.city,
          totalFloors: data.totalFloors,
        },
      });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "PROPERTY_CREATED",
          entityType: "Property",
          entityId: prop.id,
          metadata: { name: prop.name, city: prop.city },
        },
        tx
      );

      return prop;
    });

    return NextResponse.json({ property }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
