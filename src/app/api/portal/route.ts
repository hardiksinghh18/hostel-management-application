import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth, requireRole } from "@/lib/rbac";
import { handleApiError, ApiError } from "@/lib/api-error";

export async function GET() {
  try {
    const user = await requireAuth();
    requireRole(user, ["RESIDENT"]);

    const resident = await prisma.resident.findUnique({
      where: { userId: user.userId },
      include: {
        property: { select: { id: true, name: true, address: true, city: true } },
        stays: {
          where: { status: { in: ["ACTIVE", "RESERVED"] } },
          take: 1,
          include: {
            bed: {
              include: { room: { select: { roomNumber: true, floor: true, roomType: true } } },
            },
          },
        },
        invoices: { orderBy: { createdAt: "desc" } },
        ledgerEntries: { orderBy: { createdAt: "desc" }, take: 30 },
        tickets: { orderBy: { createdAt: "desc" } },
      },
    });

    if (!resident) {
      throw new ApiError(404, "Resident profile not linked to this account", "NOT_FOUND");
    }

    const announcements = await prisma.announcement.findMany({
      where: {
        organizationId: user.organizationId,
        OR: [{ propertyId: resident.propertyId }, { propertyId: null }],
      },
      orderBy: { createdAt: "desc" },
      take: 10,
    });

    return NextResponse.json({ resident, announcements });
  } catch (err) {
    return handleApiError(err);
  }
}
