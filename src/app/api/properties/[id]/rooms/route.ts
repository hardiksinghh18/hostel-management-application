import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope, assertPropertyScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";
import { assertBedQuota } from "@/lib/subscription";

const createRoomSchema = z.object({
  roomNumber: z.string().min(1).max(20),
  floor: z.number().int().min(0).max(50).default(1),
  roomType: z.enum(["SINGLE", "DOUBLE", "TRIPLE", "DORMITORY"]).default("DOUBLE"),
  capacity: z.number().int().min(1).max(20),
  defaultRentPaise: z.number().int().min(10000), // >= ₹100
  depositPaise: z.number().int().min(0).default(1000000), // ₹10,000 default
});

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "ACCOUNTANT", "MAINTENANCE"]);
    const { id: propertyId } = await context.params;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, property.organizationId);
    assertPropertyScope(user, property.id);

    const rooms = await prisma.room.findMany({
      where: { propertyId },
      include: {
        beds: {
          orderBy: { bedCode: "asc" },
          include: {
            stays: {
              where: { status: { in: ["ACTIVE", "RESERVED"] } },
              take: 1,
              include: {
                resident: {
                  select: { id: true, fullName: true, phone: true, status: true },
                },
              },
            },
          },
        },
      },
      orderBy: [{ floor: "asc" }, { roomNumber: "asc" }],
    });

    return NextResponse.json({ property, rooms });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN"]);
    const { id: propertyId } = await context.params;

    const property = await prisma.property.findUnique({ where: { id: propertyId } });
    if (!property) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, property.organizationId);
    assertPropertyScope(user, property.id);

    const body = await req.json();
    const data = createRoomSchema.parse(body);

    await assertBedQuota(user.organizationId, data.capacity);

    const room = await prisma.$transaction(async (tx) => {
      const createdRoom = await tx.room.create({
        data: {
          propertyId,
          roomNumber: data.roomNumber,
          floor: data.floor,
          roomType: data.roomType,
          capacity: data.capacity,
          defaultRentPaise: data.defaultRentPaise,
        },
      });

      // Auto-generate beds: 101-A, 101-B, etc.
      const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
      const bedData = Array.from({ length: data.capacity }, (_, idx) => ({
        propertyId,
        roomId: createdRoom.id,
        bedCode: `${data.roomNumber}-${letters[idx] ?? idx + 1}`,
        monthlyRentPaise: data.defaultRentPaise,
        depositPaise: data.depositPaise,
      }));

      await tx.bed.createMany({ data: bedData });

      await recordAuditLog(
        {
          organizationId: user.organizationId,
          actorId: user.userId,
          action: "ROOM_CREATED",
          entityType: "Room",
          entityId: createdRoom.id,
          metadata: {
            propertyId,
            roomNumber: createdRoom.roomNumber,
            bedsCreated: data.capacity,
          },
        },
        tx
      );

      return tx.room.findUnique({
        where: { id: createdRoom.id },
        include: { beds: { orderBy: { bedCode: "asc" } } },
      });
    });

    return NextResponse.json({ room }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
