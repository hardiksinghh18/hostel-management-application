import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { bookAmenitySlot } from "@/lib/services/community";
import { getAdvancedAnalytics } from "@/lib/services/analytics";

describe("HostelOps Phase 3 Edge-Case & Integrity Suite", () => {
  let orgId = "";
  let propId = "";
  let amenityId = "";
  let resident1Id = "";
  let resident2Id = "";

  beforeAll(async () => {
    const suffix = Date.now().toString(36);
    const org = await prisma.organization.create({
      data: { name: `P3Org-${suffix}`, slug: `p3-org-${suffix}`, mode: "CO_LIVING" },
    });
    orgId = org.id;

    const prop = await prisma.property.create({
      data: { organizationId: orgId, name: "P3 Tower", address: "MG Road", city: "Bengaluru" },
    });
    propId = prop.id;

    const room = await prisma.room.create({
      data: {
        propertyId: propId,
        roomNumber: "301",
        floor: 3,
        roomType: "DOUBLE",
        capacity: 2,
        defaultRentPaise: 1000000,
      },
    });

    await Promise.all([
      prisma.bed.create({
        data: { propertyId: propId, roomId: room.id, bedCode: "301-A", status: "OCCUPIED", monthlyRentPaise: 1000000 },
      }),
      prisma.bed.create({
        data: { propertyId: propId, roomId: room.id, bedCode: "301-B", status: "MAINTENANCE", monthlyRentPaise: 1000000 },
      }),
    ]);

    const amenity = await prisma.amenity.create({
      data: {
        organizationId: orgId,
        propertyId: propId,
        name: "Study Room A",
        category: "STUDY_ROOM",
        openHour: 6,
        closeHour: 22,
      },
    });
    amenityId = amenity.id;

    const [r1, r2] = await Promise.all([
      prisma.resident.create({
        data: {
          organizationId: orgId,
          propertyId: propId,
          fullName: "P3 Resident 1",
          phone: `920001${suffix}`,
          emergencyContactName: "G1",
          emergencyContactPhone: "9200010000",
        },
      }),
      prisma.resident.create({
        data: {
          organizationId: orgId,
          propertyId: propId,
          fullName: "P3 Resident 2",
          phone: `920002${suffix}`,
          emergencyContactName: "G2",
          emergencyContactPhone: "9200020000",
        },
      }),
    ]);
    resident1Id = r1.id;
    resident2Id = r2.id;

    await prisma.maintenanceTicket.create({
      data: {
        organizationId: orgId,
        propertyId: propId,
        title: "Main breaker trip",
        description: "Power outage",
        category: "Electrical",
        priority: "EMERGENCY",
        status: "OPEN",
      },
    });
  });

  afterAll(async () => {
    if (orgId) {
      await prisma.organization.delete({ where: { id: orgId } });
    }
    await prisma.$disconnect();
  });

  it("1. FR-38: Prevents overlapping amenity bookings and allows adjacent non-overlapping slots", async () => {
    const b1 = await bookAmenitySlot({
      organizationId: orgId,
      amenityId,
      residentId: resident1Id,
      bookingDate: "2026-12-15",
      startHour: 18,
      endHour: 20,
    });
    expect(b1.status).toBe("CONFIRMED");

    // Overlapping 19:00-21:00 rejected
    await expect(
      bookAmenitySlot({
        organizationId: orgId,
        amenityId,
        residentId: resident2Id,
        bookingDate: "2026-12-15",
        startHour: 19,
        endHour: 21,
      })
    ).rejects.toThrowError(/overlaps/i);

    // Adjacent 20:00-21:00 succeeds
    const b2 = await bookAmenitySlot({
      organizationId: orgId,
      amenityId,
      residentId: resident2Id,
      bookingDate: "2026-12-15",
      startHour: 20,
      endHour: 21,
    });
    expect(b2.status).toBe("CONFIRMED");
  });

  it("2. FR-36: Computes sellable-normalized benchmarks and deterministic exception alerts", async () => {
    const analytics = await getAdvancedAnalytics(orgId);
    expect(analytics.propertyBenchmarks).toHaveLength(1);
    expect(analytics.propertyBenchmarks[0].physicalBeds).toBe(2);
    expect(analytics.propertyBenchmarks[0].sellableBeds).toBe(1);
    expect(analytics.propertyBenchmarks[0].occupancyRate).toBe(100);
    expect(analytics.exceptions.some((e) => e.rule === "HIGH_PRIORITY_MAINTENANCE")).toBe(true);
  });
});
