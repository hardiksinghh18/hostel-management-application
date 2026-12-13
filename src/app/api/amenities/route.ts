import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";
import { bookAmenitySlot } from "@/lib/services/community";

const createAmenitySchema = z.object({
  type: z.literal("AMENITY"),
  propertyId: z.string().min(1),
  name: z.string().trim().min(2).max(80),
  category: z.enum(["STUDY_ROOM", "LAUNDRY", "GYM", "COMMON_AREA"]).default("COMMON_AREA"),
  openHour: z.coerce.number().int().min(0).max(23).default(6),
  closeHour: z.coerce.number().int().min(1).max(24).default(22),
});

const bookSlotSchema = z.object({
  type: z.literal("BOOKING"),
  amenityId: z.string().min(1),
  residentId: z.string().optional(),
  bookingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  startHour: z.coerce.number().int().min(0).max(23),
  endHour: z.coerce.number().int().min(1).max(24),
});

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "RESIDENT"]);

    const [amenities, bookings] = await Promise.all([
      prisma.amenity.findMany({
        where: { organizationId: user.organizationId, isActive: true },
        include: { property: { select: { name: true } } },
        orderBy: { name: "asc" },
      }),
      prisma.amenityBooking.findMany({
        where: { organizationId: user.organizationId, status: "CONFIRMED" },
        include: {
          amenity: { select: { name: true } },
          resident: { select: { id: true, fullName: true } },
        },
        orderBy: [{ bookingDate: "desc" }, { startHour: "asc" }],
        take: 50,
      }),
    ]);

    return NextResponse.json({ amenities, bookings });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    requireRole(user, ["OWNER", "ADMIN", "WARDEN", "RESIDENT"]);
    const body = await req.json();

    if (body?.type === "BOOKING") {
      requireRole(user, ["OWNER", "ADMIN", "WARDEN", "RESIDENT"]);
      const data = bookSlotSchema.parse(body);

      let residentId = data.residentId;
      if (user.role === "RESIDENT") {
        const res = await prisma.resident.findUnique({ where: { userId: user.userId } });
        if (!res) throw new ApiError(404, "Resident profile not found", "NOT_FOUND");
        residentId = res.id;
      }
      if (!residentId) throw new ApiError(400, "residentId is required", "VALIDATION_ERROR");

      const booking = await bookAmenitySlot({
        organizationId: user.organizationId,
        amenityId: data.amenityId,
        residentId,
        bookingDate: data.bookingDate,
        startHour: data.startHour,
        endHour: data.endHour,
      });

      return NextResponse.json({ booking }, { status: 201 });
    }

    requireRole(user, ["OWNER", "ADMIN"]);
    const data = createAmenitySchema.parse(body);
    const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);

    const amenity = await prisma.amenity.create({
      data: {
        organizationId: user.organizationId,
        propertyId: data.propertyId,
        name: data.name,
        category: data.category,
        openHour: data.openHour,
        closeHour: data.closeHour,
      },
    });

    return NextResponse.json({ amenity }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
