import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";

export interface BookAmenityInput {
  organizationId: string;
  amenityId: string;
  residentId: string;
  bookingDate: string; // YYYY-MM-DD
  startHour: number;
  endHour: number;
}

/**
 * FR-38: Books an amenity slot inside a transaction and prevents overlapping reservations.
 */
export async function bookAmenitySlot(input: BookAmenityInput) {
  if (input.endHour <= input.startHour) {
    throw new ApiError(400, "End hour must be after start hour", "INVALID_TIME_RANGE");
  }

  return prisma.$transaction(async (tx) => {
    const amenity = await tx.amenity.findUnique({ where: { id: input.amenityId } });
    if (!amenity || amenity.organizationId !== input.organizationId || !amenity.isActive) {
      throw new ApiError(404, "Amenity not found or inactive", "NOT_FOUND");
    }

    if (input.startHour < amenity.openHour || input.endHour > amenity.closeHour) {
      throw new ApiError(
        400,
        `Booking must be within operating hours (${amenity.openHour}:00 - ${amenity.closeHour}:00)`,
        "OUTSIDE_OPERATING_HOURS"
      );
    }

    const conflict = await tx.amenityBooking.findFirst({
      where: {
        amenityId: input.amenityId,
        bookingDate: input.bookingDate,
        status: "CONFIRMED",
        startHour: { lt: input.endHour },
        endHour: { gt: input.startHour },
      },
    });

    if (conflict) {
      throw new ApiError(
        409,
        `Time slot ${input.startHour}:00-${input.endHour}:00 overlaps with an existing reservation`,
        "SLOT_CONFLICT"
      );
    }

    return tx.amenityBooking.create({
      data: {
        organizationId: input.organizationId,
        amenityId: input.amenityId,
        residentId: input.residentId,
        bookingDate: input.bookingDate,
        startHour: input.startHour,
        endHour: input.endHour,
        status: "CONFIRMED",
      },
    });
  });
}
