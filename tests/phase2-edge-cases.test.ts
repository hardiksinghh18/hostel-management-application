import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { markAttendance, getUnexplainedAbsences, verifyGatePass } from "@/lib/services/supervision";
import { recordUtilityReadingAndSplit, completeHousekeepingTask } from "@/lib/services/facilities";

describe("HostelOps Phase 2 Edge-Case & Integrity Suite", () => {
  let orgId = "";
  let propId = "";
  let roomId = "";
  let bed1Id = "";
  let bed2Id = "";
  let actorId = "";
  let resident1Id = "";
  let resident2Id = "";

  beforeAll(async () => {
    const suffix = Date.now().toString(36);
    const org = await prisma.organization.create({
      data: { name: `P2Org-${suffix}`, slug: `p2-org-${suffix}`, mode: "COLLEGE" },
    });
    orgId = org.id;

    const user = await prisma.user.create({
      data: {
        organizationId: orgId,
        email: `p2-warden-${suffix}@example.com`,
        passwordHash: "hash",
        name: "Test Warden",
        role: "WARDEN",
      },
    });
    actorId = user.id;

    const prop = await prisma.property.create({
      data: { organizationId: orgId, name: "P2 Hostel", address: "1st Main", city: "Bengaluru" },
    });
    propId = prop.id;

    const room = await prisma.room.create({
      data: {
        propertyId: propId,
        roomNumber: "P201",
        floor: 2,
        roomType: "DOUBLE",
        capacity: 2,
        defaultRentPaise: 900000,
      },
    });
    roomId = room.id;

    const [b1, b2] = await Promise.all([
      prisma.bed.create({
        data: {
          propertyId: propId,
          roomId,
          bedCode: "P201-A",
          status: "OCCUPIED",
          monthlyRentPaise: 900000,
        },
      }),
      prisma.bed.create({
        data: {
          propertyId: propId,
          roomId,
          bedCode: "P201-B",
          status: "CLEANING",
          monthlyRentPaise: 900000,
        },
      }),
    ]);
    bed1Id = b1.id;
    bed2Id = b2.id;

    const [r1, r2] = await Promise.all([
      prisma.resident.create({
        data: {
          organizationId: orgId,
          propertyId: propId,
          fullName: "P2 Resident 1",
          phone: `910001${suffix}`,
          emergencyContactName: "G1",
          emergencyContactPhone: "9100010000",
          status: "ACTIVE",
        },
      }),
      prisma.resident.create({
        data: {
          organizationId: orgId,
          propertyId: propId,
          fullName: "P2 Resident 2",
          phone: `910002${suffix}`,
          emergencyContactName: "G2",
          emergencyContactPhone: "9100020000",
          status: "ACTIVE",
        },
      }),
    ]);
    resident1Id = r1.id;
    resident2Id = r2.id;

    await prisma.stayAllocation.create({
      data: {
        organizationId: orgId,
        propertyId: propId,
        residentId: resident1Id,
        bedId: bed1Id,
        status: "ACTIVE",
        monthlyRentPaise: 900000,
        depositPaise: 1000000,
      },
    });
  });

  afterAll(async () => {
    if (orgId) {
      await prisma.organization.delete({ where: { id: orgId } });
    }
    await prisma.$disconnect();
  });

  it("1. FR-18: Excludes residents on APPROVED leave from unexplained absences", async () => {
    const today = new Date().toISOString().slice(0, 10);
    await markAttendance({
      organizationId: orgId,
      actorId,
      propertyId: propId,
      residentId: resident1Id,
      sessionDate: today,
      sessionType: "EVENING",
      status: "ABSENT",
    });
    await markAttendance({
      organizationId: orgId,
      actorId,
      propertyId: propId,
      residentId: resident2Id,
      sessionDate: today,
      sessionType: "EVENING",
      status: "ABSENT",
    });

    await prisma.leavePass.create({
      data: {
        organizationId: orgId,
        propertyId: propId,
        residentId: resident1Id,
        destination: "Home",
        reason: "Family",
        departureTime: new Date(Date.now() - 2 * 60 * 60 * 1000),
        expectedReturn: new Date(Date.now() + 24 * 60 * 60 * 1000),
        expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        passCode: `GP-TEST-${Date.now()}`,
        status: "APPROVED",
      },
    });

    const missing = await getUnexplainedAbsences(orgId, propId, today);
    expect(missing.map((m) => m.residentId)).toEqual([resident2Id]);
  });

  it("2. FR-19: Single-use gate pass allows 1 exit, blocks duplicate exit, and rejects expired pass", async () => {
    const pass = await prisma.leavePass.findFirst({ where: { organizationId: orgId } });
    expect(pass).not.toBeNull();

    const exitRes = await verifyGatePass({
      organizationId: orgId,
      actorId,
      passCode: pass!.passCode,
      action: "EXIT",
    });
    expect(exitRes.pass.status).toBe("EXITED");

    await expect(
      verifyGatePass({
        organizationId: orgId,
        actorId,
        passCode: pass!.passCode,
        action: "EXIT",
      })
    ).rejects.toThrowError(/must be APPROVED/i);

    const expiredPass = await prisma.leavePass.create({
      data: {
        organizationId: orgId,
        propertyId: propId,
        residentId: resident2Id,
        destination: "Mall",
        reason: "Errand",
        departureTime: new Date("2026-12-10T08:00:00.000Z"),
        expectedReturn: new Date("2026-12-10T20:00:00.000Z"),
        expiresAt: new Date("2026-12-10T12:00:00.000Z"),
        passCode: `GP-EXP-${Date.now()}`,
        status: "APPROVED",
      },
    });

    await expect(
      verifyGatePass({
        organizationId: orgId,
        actorId,
        passCode: expiredPass.passCode,
        action: "EXIT",
      })
    ).rejects.toThrowError(/expired/i);
  });

  it("3. FR-24: Rejects negative meter reading unless reset, and posts split charge to active occupant", async () => {
    await expect(
      recordUtilityReadingAndSplit({
        organizationId: orgId,
        actorId,
        propertyId: propId,
        roomId,
        utilityType: "ELECTRICITY",
        billingPeriod: "2026-12",
        previousReading: 500,
        currentReading: 450,
        ratePerUnitPaise: 800,
        isMeterReset: false,
      })
    ).rejects.toThrowError(/negative|less than/i);

    const split = await recordUtilityReadingAndSplit({
      organizationId: orgId,
      actorId,
      propertyId: propId,
      roomId,
      utilityType: "ELECTRICITY",
      billingPeriod: "2026-12",
      previousReading: 500,
      currentReading: 550,
      ratePerUnitPaise: 800,
      isMeterReset: false,
    });
    expect(split.reading.totalAmountPaise).toBe(40000);
    expect(split.chargedResidents).toBe(1);
  });

  it("4. FR-26: Completing housekeeping turnover task releases CLEANING bed to VACANT", async () => {
    const task = await prisma.housekeepingTask.create({
      data: {
        organizationId: orgId,
        propertyId: propId,
        roomId,
        bedId: bed2Id,
        taskType: "BED_TURNOVER",
      },
    });

    const res = await completeHousekeepingTask(orgId, actorId, task.id);
    expect(res.releasedBedId).toBe(bed2Id);

    const bed = await prisma.bed.findUnique({ where: { id: bed2Id } });
    expect(bed?.status).toBe("VACANT");
  });
});
