import { describe, it, expect, beforeAll, afterAll, vi } from "vitest";
import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword, assertAuthSecretConfigured } from "@/lib/auth";
import { checkLoginRateLimit, recordLoginFailure, clearLoginRateLimit } from "@/lib/rate-limit";
import {
  allocateBed,
  reserveBed,
  checkInReservation,
  transferBed,
} from "@/lib/services/allocation";
import {
  generateMonthlyInvoices,
  applyInvoiceDiscount,
  applyLateFees,
  recordPayment,
  settleCheckoutAndDeposit,
  finalizeDepositRefund,
} from "@/lib/services/billing";
import { parseCsvLine } from "@/app/api/residents/import/route";
import { assertPropertyQuota } from "@/lib/subscription";

// Mock next/headers cookies() so HTTP route handlers can be tested with real signed session cookies or mocked session
let activeMockSession: {
  userId: string;
  organizationId: string;
  propertyId: string | null;
  role: string;
  email: string;
  name: string;
} | null = null;

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return {
    ...actual,
    getSession: vi.fn(async () => activeMockSession),
  };
});

import { GET as getResidentsRoute } from "@/app/api/residents/route";
import { POST as createPropertyRoute } from "@/app/api/properties/route";
import { POST as generateInvoicesRoute } from "@/app/api/invoices/generate/route";
import { GET as getResidentDocsRoute } from "@/app/api/residents/[id]/documents/route";
import { GET as getPaymentReceiptRoute } from "@/app/api/payments/[id]/receipt/route";

describe("Phase 1 Fixes, HTTP RBAC/Tenant Isolation & Edge Cases", () => {
  let orgAId = "";
  let orgBId = "";
  let ownerAId = "";
  let approverAId = "";
  let residentUserAId = "";
  let ownerBId = "";
  let propAId = "";
  let bed1Id = "";
  let bed2Id = "";
  let bed3Id = "";
  let resA1Id = "";
  let resA2Id = "";
  let paymentAId = "";

  beforeAll(async () => {
    const suffix = Date.now();
    const passwordHash = await hashPassword("Password123!");

    const orgA = await prisma.organization.create({
      data: { name: `Phase1 Org A ${suffix}`, slug: `p1-a-${suffix}`, mode: "PRIVATE_HOSTEL" },
    });
    orgAId = orgA.id;

    const orgB = await prisma.organization.create({
      data: { name: `Phase1 Org B ${suffix}`, slug: `p1-b-${suffix}`, mode: "PRIVATE_HOSTEL" },
    });
    orgBId = orgB.id;

    const [ownerA, approverA, residentUserA, ownerB] = await Promise.all([
      prisma.user.create({
        data: {
          organizationId: orgAId,
          email: `owner-a-${suffix}@test.in`,
          passwordHash,
          name: "Owner A",
          role: "OWNER",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: orgAId,
          email: `admin-a-${suffix}@test.in`,
          passwordHash,
          name: "Admin A",
          role: "ADMIN",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: orgAId,
          email: `res-a-${suffix}@test.in`,
          passwordHash,
          name: "Resident User A",
          role: "RESIDENT",
        },
      }),
      prisma.user.create({
        data: {
          organizationId: orgBId,
          email: `owner-b-${suffix}@test.in`,
          passwordHash,
          name: "Owner B",
          role: "OWNER",
        },
      }),
    ]);

    ownerAId = ownerA.id;
    approverAId = approverA.id;
    residentUserAId = residentUserA.id;
    ownerBId = ownerB.id;

    const propA = await prisma.property.create({
      data: { organizationId: orgAId, name: "Hostel A", address: "1 MG Road", city: "Bengaluru" },
    });
    propAId = propA.id;

    const room = await prisma.room.create({
      data: {
        propertyId: propAId,
        roomNumber: "201",
        floor: 2,
        roomType: "TRIPLE",
        capacity: 3,
        defaultRentPaise: 900000,
      },
    });

    const [b1, b2, b3] = await Promise.all([
      prisma.bed.create({
        data: { propertyId: propAId, roomId: room.id, bedCode: "201-A", monthlyRentPaise: 900000, depositPaise: 1000000 },
      }),
      prisma.bed.create({
        data: { propertyId: propAId, roomId: room.id, bedCode: "201-B", monthlyRentPaise: 1200000, depositPaise: 1000000 },
      }),
      prisma.bed.create({
        data: { propertyId: propAId, roomId: room.id, bedCode: "201-C", monthlyRentPaise: 900000, depositPaise: 1000000 },
      }),
    ]);
    bed1Id = b1.id;
    bed2Id = b2.id;
    bed3Id = b3.id;

    const [r1, r2] = await Promise.all([
      prisma.resident.create({
        data: {
          organizationId: orgAId,
          propertyId: propAId,
          userId: residentUserAId,
          fullName: "Resident One",
          phone: `91${String(suffix).slice(-8)}`,
          emergencyContactName: "Parent One",
          emergencyContactPhone: "9800000001",
          status: "PROSPECT",
        },
      }),
      prisma.resident.create({
        data: {
          organizationId: orgAId,
          propertyId: propAId,
          fullName: "Resident Two",
          phone: `92${String(suffix).slice(-8)}`,
          emergencyContactName: "Parent Two",
          emergencyContactPhone: "9800000002",
          status: "PROSPECT",
        },
      }),
    ]);
    resA1Id = r1.id;
    resA2Id = r2.id;
  });

  afterAll(async () => {
    activeMockSession = null;
    await prisma.organization.deleteMany({ where: { id: { in: [orgAId, orgBId] } } });
  });

  it("1. Security: refuses missing AUTH_SECRET and rate-limits repeated login failures", () => {
    const prev = process.env.AUTH_SECRET;
    try {
      delete process.env.AUTH_SECRET;
      expect(() => assertAuthSecretConfigured()).toThrow(/AUTH_SECRET/);
    } finally {
      process.env.AUTH_SECRET = prev;
    }

    const key = `127.0.0.1:attacker-${Date.now()}@test.in`;
    clearLoginRateLimit(key);
    for (let i = 0; i < 10; i++) {
      expect(checkLoginRateLimit(key).allowed).toBe(true);
      recordLoginFailure(key);
    }
    expect(checkLoginRateLimit(key).allowed).toBe(false);
    clearLoginRateLimit(key);
  });

  it("2. HTTP RBAC & Cross-Tenant Isolation: rejects unauthenticated, RESIDENT, and cross-org requests", async () => {
    activeMockSession = null;
    const unauthRes = await getResidentsRoute(new NextRequest("http://localhost/api/residents"));
    expect(unauthRes.status).toBe(401);

    // RESIDENT must be rejected on staff-only endpoints
    activeMockSession = {
      userId: residentUserAId,
      organizationId: orgAId,
      propertyId: propAId,
      role: "RESIDENT",
      email: "res@test.in",
      name: "Resident User A",
    };
    const resList = await getResidentsRoute(new NextRequest("http://localhost/api/residents"));
    expect(resList.status).toBe(403);

    const createProp = await createPropertyRoute(
      new NextRequest("http://localhost/api/properties", {
        method: "POST",
        body: JSON.stringify({ name: "Rogue Hostel", address: "123 St", city: "Pune", totalFloors: 2 }),
      })
    );
    expect(createProp.status).toBe(403);

    const genInv = await generateInvoicesRoute(
      new NextRequest("http://localhost/api/invoices/generate", {
        method: "POST",
        body: JSON.stringify({ billingPeriod: "2027-01" }),
      })
    );
    expect(genInv.status).toBe(403);

    // Cross-organization OWNER (Org B) must be rejected when accessing Org A resident docs
    activeMockSession = {
      userId: ownerBId,
      organizationId: orgBId,
      propertyId: null,
      role: "OWNER",
      email: "owner-b@test.in",
      name: "Owner B",
    };
    const crossOrgDocs = await getResidentDocsRoute(new NextRequest("http://localhost/api/residents/x/documents"), {
      params: Promise.resolve({ id: resA1Id }),
    });
    expect(crossOrgDocs.status).toBe(403);
  });

  it("3. FR-06/FR-03: Reserve bed keeps bed RESERVED until explicit check-in, and handles expired hold", async () => {
    const expiredStay = await reserveBed({
      organizationId: orgAId,
      actorId: ownerAId,
      residentId: resA1Id,
      bedId: bed1Id,
      holdHours: -1, // already expired
    });
    expect(expiredStay.status).toBe("RESERVED");
    const reservedBed = await prisma.bed.findUnique({ where: { id: bed1Id } });
    expect(reservedBed?.status).toBe("RESERVED");

    await expect(
      checkInReservation({ organizationId: orgAId, actorId: ownerAId, stayId: expiredStay.id })
    ).rejects.toThrow(/expired/i);

    const releasedBed = await prisma.bed.findUnique({ where: { id: bed1Id } });
    expect(releasedBed?.status).toBe("VACANT");

    // Now reserve with valid hold and check in
    const validHold = await reserveBed({
      organizationId: orgAId,
      actorId: ownerAId,
      residentId: resA1Id,
      bedId: bed1Id,
      holdHours: 48,
    });
    const checkedIn = await checkInReservation({
      organizationId: orgAId,
      actorId: ownerAId,
      stayId: validHold.id,
      checkInDate: new Date("2027-01-16T00:00:00.000Z"), // mid-month check-in (16/31 days)
    });
    expect(checkedIn.status).toBe("ACTIVE");
    const occupiedBed = await prisma.bed.findUnique({ where: { id: bed1Id } });
    expect(occupiedBed?.status).toBe("OCCUPIED");
  });

  it("4. FR-07 & Concurrency: Proration, concurrent invoice generation, discounts, late fees & transfer billing", async () => {
    // Concurrent invoice generation runs must both succeed cleanly without P2002 failure
    const [run1, run2] = await Promise.all([
      generateMonthlyInvoices({
        organizationId: orgAId,
        actorId: ownerAId,
        billingPeriod: "2027-01",
        dueDate: new Date("2027-01-05T00:00:00.000Z"),
      }),
      generateMonthlyInvoices({
        organizationId: orgAId,
        actorId: ownerAId,
        billingPeriod: "2027-01",
        dueDate: new Date("2027-01-05T00:00:00.000Z"),
      }),
    ]);
    expect(run1.createdCount + run2.createdCount).toBe(1);

    const inv = await prisma.invoice.findFirst({
      where: { organizationId: orgAId, residentId: resA1Id, billingPeriod: "2027-01" },
    });
    expect(inv).not.toBeNull();
    // 16 days out of 31 days in Jan 2027 on 900000 paise = 464516 paise
    expect(inv!.prorationDays).toBe(16);
    expect(inv!.amountPaise).toBe(Math.round((900000 * 16) / 31));

    // Apply discount
    const discounted = await applyInvoiceDiscount({
      organizationId: orgAId,
      actorId: ownerAId,
      invoiceId: inv!.id,
      discountPaise: 50000,
      reason: "Early bird concession",
    });
    expect(discounted.discountPaise).toBe(50000);
    expect(discounted.amountPaise).toBe(inv!.amountPaise - 50000);

    // Apply late fee
    const lateResult = await applyLateFees({
      organizationId: orgAId,
      actorId: ownerAId,
      billingPeriod: "2027-01",
      feePaise: 25000,
      asOfDate: new Date("2027-01-10T00:00:00.000Z"),
    });
    expect(lateResult.appliedCount).toBe(1);

    // Mid-month transfer from bed1 (900000) to bed2 (1200000) creates prorated upgrade invoice
    const activeStay = await prisma.stayAllocation.findFirst({
      where: { organizationId: orgAId, residentId: resA1Id, status: "ACTIVE" },
    });
    const newStay = await transferBed({
      organizationId: orgAId,
      actorId: ownerAId,
      stayId: activeStay!.id,
      targetBedId: bed2Id,
      reason: "Upgrade to larger bed",
    });
    const xferInv = await prisma.invoice.findUnique({
      where: { idempotencyKey: `XFER:${newStay.id}` },
    });
    expect(xferInv).not.toBeNull();
    expect(xferInv!.amountPaise).toBeGreaterThan(0);
  });

  it("5. FR-08: Concurrent payments serialize safely, handle overpayment credit, and serve receipt", async () => {
    const inv = await prisma.invoice.findFirst({
      where: { organizationId: orgAId, residentId: resA1Id, billingPeriod: "2027-01" },
    });
    expect(inv).not.toBeNull();

    // Two concurrent partial payments of 100000 each -> total paidPaise must be 200000 (no lost update)
    const [p1, p2] = await Promise.all([
      recordPayment({
        organizationId: orgAId,
        actorId: ownerAId,
        residentId: resA1Id,
        invoiceId: inv!.id,
        amountPaise: 100000,
        method: "UPI",
        idempotencyKey: `CONC-1-${Date.now()}`,
      }),
      recordPayment({
        organizationId: orgAId,
        actorId: ownerAId,
        residentId: resA1Id,
        invoiceId: inv!.id,
        amountPaise: 100000,
        method: "CARD",
        idempotencyKey: `CONC-2-${Date.now()}`,
      }),
    ]);
    paymentAId = p1.payment.id;
    expect(p1.payment.receiptNumber).toMatch(/^RCPT-/);
    expect(p2.payment.receiptNumber).toMatch(/^RCPT-/);

    const afterConcurrent = await prisma.invoice.findUnique({ where: { id: inv!.id } });
    expect(afterConcurrent?.paidPaise).toBe(200000);

    // Overpay by 50000 -> invoice paidPaise capped at amountPaise, excess goes to creditBalancePaise
    const remaining = afterConcurrent!.amountPaise - afterConcurrent!.paidPaise;
    const overpay = await recordPayment({
      organizationId: orgAId,
      actorId: ownerAId,
      residentId: resA1Id,
      invoiceId: inv!.id,
      amountPaise: remaining + 50000,
      method: "BANK_TRANSFER",
      idempotencyKey: `OVER-${Date.now()}`,
    });
    expect(overpay.payment.excessCreditPaise).toBe(50000);

    const updatedRes = await prisma.resident.findUnique({ where: { id: resA1Id } });
    expect(updatedRes?.creditBalancePaise).toBe(50000);

    // Cross-org receipt access denied; ownerA receipt download returns 200 HTML
    activeMockSession = {
      userId: ownerBId,
      organizationId: orgBId,
      propertyId: null,
      role: "OWNER",
      email: "owner-b@test.in",
      name: "Owner B",
    };
    const deniedReceipt = await getPaymentReceiptRoute(new NextRequest("http://localhost/api/payments/x/receipt"), {
      params: Promise.resolve({ id: paymentAId }),
    });
    expect(deniedReceipt.status).toBe(403);

    activeMockSession = {
      userId: ownerAId,
      organizationId: orgAId,
      propertyId: null,
      role: "OWNER",
      email: "owner-a@test.in",
      name: "Owner A",
    };
    const okReceipt = await getPaymentReceiptRoute(new NextRequest("http://localhost/api/payments/x/receipt"), {
      params: Promise.resolve({ id: paymentAId }),
    });
    expect(okReceipt.status).toBe(200);
  });

  it("6. FR-10: Checkout enforces notice period, nets dues, and requires Maker-Checker approval", async () => {
    const stay = await allocateBed({
      organizationId: orgAId,
      actorId: ownerAId,
      residentId: resA2Id,
      bedId: bed3Id,
      depositPaise: 1000000,
    });

    // Enforce notice period rejects checkout without notice
    await expect(
      settleCheckoutAndDeposit({
        organizationId: orgAId,
        actorId: ownerAId,
        stayId: stay.id,
        deductions: [{ reason: "Painting", amountPaise: 100000 }],
        enforceNoticePeriod: true,
        requireApproval: true,
      })
    ).rejects.toThrow(/Notice period not met/i);

    // With waiveNoticePeriod + requireApproval: creates DRAFT settlement + ApprovalRequest
    const draft = await settleCheckoutAndDeposit({
      organizationId: orgAId,
      actorId: ownerAId,
      stayId: stay.id,
      deductions: [{ reason: "Painting", amountPaise: 100000 }],
      enforceNoticePeriod: true,
      waiveNoticePeriod: true,
      requireApproval: true,
    });
    expect(draft.status).toBe("DRAFT");
    expect(draft.refundablePaise).toBe(900000);
    expect(draft.approvalRequestId).not.toBeNull();

    // Approver (different user) finalizes refund
    const finalized = await finalizeDepositRefund({
      organizationId: orgAId,
      settlementId: draft.id,
      approvedById: approverAId,
    });
    expect(finalized.status).toBe("REFUNDED");
    expect(finalized.refundedPaise).toBe(900000);
  });

  it("7. FR-05 & FR-17: Quoted CSV parsing handles commas in quotes, and subscription quota blocks excess", async () => {
    const parsed = parseCsvLine('"Sharma, Aarav",9876543210,aarav@student.in,"Sharma, Rajesh",9876543200,500');
    expect(parsed).toEqual([
      "Sharma, Aarav",
      "9876543210",
      "aarav@student.in",
      "Sharma, Rajesh",
      "9876543200",
      "500",
    ]);

    // Starter plan maxProperties is 3; setting maxProperties to 1 blocks adding a 2nd property
    await prisma.organization.update({ where: { id: orgAId }, data: { maxProperties: 1 } });
    await expect(assertPropertyQuota(orgAId)).rejects.toThrow(/Property quota reached/i);
  });
});
