import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole, assertOrgScope } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";

const menuSchema = z.object({
  type: z.literal("MENU"),
  propertyId: z.string().min(1),
  menuDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: z.enum(["BREAKFAST", "LUNCH", "DINNER"]),
  items: z.string().trim().min(2).max(300),
  cutoffHour: z.coerce.number().int().min(0).max(23).default(20),
});

const bookingSchema = z.object({
  type: z.literal("BOOKING"),
  menuDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mealType: z.enum(["BREAKFAST", "LUNCH", "DINNER"]),
  optedIn: z.boolean(),
  guestCount: z.coerce.number().int().min(0).max(10).default(0),
});

export async function GET(req: NextRequest) {
  try {
    const user = await requireAuth();
    const { searchParams } = new URL(req.url);
    const menuDate = searchParams.get("date") ?? new Date().toISOString().slice(0, 10);

    const [menus, bookings] = await Promise.all([
      prisma.messMenu.findMany({
        where: {
          organizationId: user.organizationId,
          ...(user.propertyId ? { propertyId: user.propertyId } : {}),
        },
        include: { property: { select: { name: true } } },
        orderBy: [{ menuDate: "desc" }, { mealType: "asc" }],
        take: 30,
      }),
      prisma.mealBooking.findMany({
        where: {
          organizationId: user.organizationId,
          menuDate,
          optedIn: true,
        },
        select: { mealType: true, guestCount: true },
      }),
    ]);

    const counts = { BREAKFAST: 0, LUNCH: 0, DINNER: 0 };
    for (const b of bookings) {
      counts[b.mealType] += 1 + b.guestCount;
    }

    return NextResponse.json({ menus, counts, menuDate });
  } catch (err) {
    return handleApiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = await req.json();

    if (body?.type === "BOOKING") {
      requireRole(user, ["RESIDENT"]);
      const data = bookingSchema.parse(body);
      const resident = await prisma.resident.findUnique({ where: { userId: user.userId } });
      if (!resident) throw new ApiError(404, "Resident profile not found", "NOT_FOUND");

      const booking = await prisma.mealBooking.upsert({
        where: {
          residentId_menuDate_mealType: {
            residentId: resident.id,
            menuDate: data.menuDate,
            mealType: data.mealType,
          },
        },
        update: { optedIn: data.optedIn, guestCount: data.guestCount },
        create: {
          organizationId: user.organizationId,
          propertyId: resident.propertyId,
          residentId: resident.id,
          menuDate: data.menuDate,
          mealType: data.mealType,
          optedIn: data.optedIn,
          guestCount: data.guestCount,
        },
      });
      return NextResponse.json({ booking }, { status: 201 });
    }

    requireRole(user, ["OWNER", "ADMIN", "MESS_STAFF"]);
    const data = menuSchema.parse(body);
    const prop = await prisma.property.findUnique({ where: { id: data.propertyId } });
    if (!prop) throw new ApiError(404, "Property not found", "NOT_FOUND");
    assertOrgScope(user, prop.organizationId);

    const menu = await prisma.messMenu.upsert({
      where: {
        propertyId_menuDate_mealType: {
          propertyId: data.propertyId,
          menuDate: data.menuDate,
          mealType: data.mealType,
        },
      },
      update: { items: data.items, cutoffHour: data.cutoffHour },
      create: {
        organizationId: user.organizationId,
        propertyId: data.propertyId,
        menuDate: data.menuDate,
        mealType: data.mealType,
        items: data.items,
        cutoffHour: data.cutoffHour,
      },
    });

    return NextResponse.json({ menu }, { status: 201 });
  } catch (err) {
    return handleApiError(err);
  }
}
