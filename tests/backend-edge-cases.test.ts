import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { prisma } from "@/lib/prisma";
import { allocateBed, transferBed } from "@/lib/services/allocation";
import {
  generateMonthlyInvoices,
  recordPayment,
  settleCheckoutAndDeposit,
} from "@/lib/services/billing";
import { assertOrgScope, requireRole } from "@/lib/rbac";
import { ApiError } from "@/lib/api-error";

describe("HostelOps Backend Edge-Case & Integrity Suite", () => {
  let orgId = "";
  let propId = "";
  let actorId = "";
  let bedVacant1Id = "";
  let bedVacant2Id = "";
  let bedMaintId = "";
  let resident1Id = "";
  let resident2Id = "";

  beforeAll(async () => {
    const suffix = Date.now().toString(36);
    const org = await prisma.organization.create({
      data: { name: `TestOrg-${suffix}`, slug: `test-org-${suffix}`, mode: "PG" },
    });
    orgId = org.id;

    const user = await prisma.user.create({
      data: {
        organizationId: orgId,
        email: `test-owner-${suffix}@example.com`,
        passwordHash: "hash",
        name: "Test Owner",
        role: "OWNER",
      },
    });
    actorId = user.id;

    const prop = await prisma.property.create({
      data: {
        organizationId: orgId,
        name: "Test Hostel",
        address: "123 Test St",
        city: "Bengaluru",
      },
    });
    propId = prop.id;

    const room = await prisma.room.create({
      data: {
        propertyId: propId,
        roomNumber: "T101",
        floor: 1,
        roomType: "TRIPLE",
        capacity: 3,
        defaultRentPaise: 800000,
      },
    });

    const [b1, b2, b3] = await Promise.all([
      prisma.bed.create({
        data: {
          propertyId: propId,
          roomId: room.id,
          bedCode: "T101-A",
          status: "VACANT",
          monthlyRentPaise: 800000,
          depositPaise: 1000000, // ₹10,000
        },
      }),
      prisma.bed.create({
        data: {
          propertyId: propId,
          roomId: room.id,
          bedCode: "T101-B",
          status: "VACANT",
          monthlyRentPaise: 900000,
          depositPaise: 1000000,
        },
      }),
      prisma.bed.create({
        data: {
          propertyId: propId,
          roomId: room.id,
          bedCode: "T101-C",
          status: "MAINTENANCE",
          monthlyRentPaise: 800000,
          depositPaise: 1000000,
        },
      }),
    ]);

    bedVacant1Id = b1.id;
    bedVacant2Id = b2.id;
    bedMaintId = b3.id;

    const [r1, r2] = await Promise.all([
      prisma.resident.create({
        data: {
          organizationId: orgId,
          propertyId: propId,
          fullName: "Concurrent Resident 1",
          phone: `900001${suffix}`,
          emergencyContactName: "EC 1",
          emergencyContactPhone: "9000010000",
        },
      }),
      prisma.resident.create({
        data: {
          organizationId: orgId,
          propertyId: propId,
          fullName: "Concurrent Resident 2",
          phone: `900002${suffix}`,
          emergencyContactName: "EC 2",
          emergencyContactPhone: "9000020000",
        },
      }),
    ]);

    resident1Id = r1.id;
    resident2Id = r2.id;
  });

  afterAll(async () => {
    if (orgId) {
      await prisma.organization.delete({ where: { id: orgId } });
    }
    await prisma.$disconnect();
  });

  it("1. Enforces multi-tenant isolation and role-based access (deny-by-default)", () => {
    const maintSession = {
      userId: actorId,
      organizationId: orgId,
      propertyId: propId,
      role: "MAINTENANCE" as const,
      email: "m@test.com",
      name: "Maint",
    };

    expect(() => assertOrgScope(maintSession, "other-org-id")).toThrowError(ApiError);
    expect(() => requireRole(maintSession, ["OWNER", "ACCOUNTANT"])).toThrowError(ApiError);
  });

  it("2. Rejects allocation of a bed under MAINTENANCE", async () => {
    await expect(
      allocateBed({
        organizationId: orgId,
        actorId,
        residentId: resident1Id,
        bedId: bedMaintId,
      })
    ).rejects.toThrowError(/maintenance/i);
  });

  it("3. Handles concurrent bed allocation atomically (only 1 winner, 1 conflict)", async () => {
    const results = await Promise.allSettled([
      allocateBed({
        organizationId: orgId,
        actorId,
        residentId: resident1Id,
        bedId: bedVacant1Id,
      }),
      allocateBed({
        organizationId: orgId,
        actorId,
        residentId: resident2Id,
        bedId: bedVacant1Id,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
  });

  it("4. Atomically transfers active resident to new bed and marks old bed CLEANING", async () => {
    const activeStay = await prisma.stayAllocation.findFirst({
      where: { organizationId: orgId, status: "ACTIVE" },
    });
    expect(activeStay).not.toBeNull();

    const newStay = await transferBed({
      organizationId: orgId,
      actorId,
      stayId: activeStay!.id,
      targetBedId: bedVacant2Id,
      reason: "Upgrade to window bed",
    });

    expect(newStay.bedId).toBe(bedVacant2Id);
    expect(newStay.status).toBe("ACTIVE");

    const oldBed = await prisma.bed.findUnique({ where: { id: activeStay!.bedId } });
    expect(oldBed?.status).toBe("CLEANING");
  });

  it("5. Generates monthly invoices idempotently (zero duplicates on re-run)", async () => {
    await prisma.stayAllocation.updateMany({
      where: { organizationId: orgId, status: "ACTIVE" },
      data: { checkInDate: new Date("2026-12-01T00:00:00.000Z") },
    });

    const first = await generateMonthlyInvoices({
      organizationId: orgId,
      actorId,
      billingPeriod: "2026-12",
      dueDate: new Date("2026-12-10"),
    });
    expect(first.createdCount).toBe(1);

    const second = await generateMonthlyInvoices({
      organizationId: orgId,
      actorId,
      billingPeriod: "2026-12",
      dueDate: new Date("2026-12-10"),
    });
    expect(second.createdCount).toBe(0);
    expect(second.skippedCount).toBe(1);
  });

  it("6. Records partial payments idempotently without duplicate postings", async () => {
    const invoice = await prisma.invoice.findFirst({
      where: { organizationId: orgId, billingPeriod: "2026-12", idempotencyKey: { startsWith: "INV:" } },
    });
    expect(invoice).not.toBeNull();

    const key = `TEST-PAY-${Date.now()}`;
    const p1 = await recordPayment({
      organizationId: orgId,
      actorId,
      residentId: invoice!.residentId,
      invoiceId: invoice!.id,
      amountPaise: 400000, // ₹4,000 partial
      method: "UPI",
      idempotencyKey: key,
    });
    expect(p1.duplicate).toBe(false);

    const p2 = await recordPayment({
      organizationId: orgId,
      actorId,
      residentId: invoice!.residentId,
      invoiceId: invoice!.id,
      amountPaise: 400000,
      method: "UPI",
      idempotencyKey: key,
    });
    expect(p2.duplicate).toBe(true);

    const updatedInv = await prisma.invoice.findUnique({ where: { id: invoice!.id } });
    expect(updatedInv?.status).toBe("PARTIAL");
    expect(updatedInv?.paidPaise).toBe(400000);
  });

  it("7. Settles checkout deposit (10000 - 2000 = 8000), blocks over-deduction & duplicate refund", async () => {
    const activeStay = await prisma.stayAllocation.findFirst({
      where: { organizationId: orgId, status: "ACTIVE" },
    });
    expect(activeStay).not.toBeNull();

    // Clear remaining open invoice balance so deposit settlement tests pure 10000 - 2000 = 8000
    await prisma.invoice.updateMany({
      where: { organizationId: orgId, residentId: activeStay!.residentId, status: { in: ["PENDING", "PARTIAL"] } },
      data: { status: "PAID" },
    });

    // Over-deduction rejected
    await expect(
      settleCheckoutAndDeposit({
        organizationId: orgId,
        actorId,
        stayId: activeStay!.id,
        deductions: [{ reason: "Excessive", amountPaise: 1500000 }],
      })
    ).rejects.toThrowError(/exceed/i);

    // Valid settlement: ₹10,000 - ₹2,000 = ₹8,000
    const settlement = await settleCheckoutAndDeposit({
      organizationId: orgId,
      actorId,
      stayId: activeStay!.id,
      deductions: [{ reason: "Repainting", amountPaise: 200000 }],
    });

    expect(settlement.depositHeldPaise).toBe(1000000);
    expect(settlement.deductionsPaise).toBe(200000);
    expect(settlement.refundablePaise).toBe(800000);
    expect(settlement.status).toBe("REFUNDED");

    // Duplicate refund prevented
    await expect(
      settleCheckoutAndDeposit({
        organizationId: orgId,
        actorId,
        stayId: activeStay!.id,
        deductions: [],
      })
    ).rejects.toThrowError(/already been refunded/i);
  });
});
