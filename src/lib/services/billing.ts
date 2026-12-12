import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";
import type { PaymentMethod } from "@prisma/client";

export interface GenerateInvoicesInput {
  organizationId: string;
  actorId: string;
  propertyId?: string;
  billingPeriod: string; // e.g. "2026-12"
  dueDate: Date;
}

/**
 * Idempotently generates monthly rent invoices for all ACTIVE stays.
 * Re-running for the same billingPeriod produces zero duplicates.
 */
export async function generateMonthlyInvoices(input: GenerateInvoicesInput) {
  const activeStays = await prisma.stayAllocation.findMany({
    where: {
      organizationId: input.organizationId,
      status: "ACTIVE",
      ...(input.propertyId ? { propertyId: input.propertyId } : {}),
    },
    include: {
      bed: { select: { bedCode: true } },
    },
  });

  let createdCount = 0;
  let skippedCount = 0;

  for (const stay of activeStays) {
    const idempotencyKey = `INV:${stay.id}:${input.billingPeriod}`;
    const existing = await prisma.invoice.findUnique({ where: { idempotencyKey } });
    if (existing) {
      skippedCount++;
      continue;
    }

    await prisma.$transaction(async (tx) => {
      const inv = await tx.invoice.create({
        data: {
          organizationId: input.organizationId,
          propertyId: stay.propertyId,
          residentId: stay.residentId,
          stayId: stay.id,
          billingPeriod: input.billingPeriod,
          dueDate: input.dueDate,
          amountPaise: stay.monthlyRentPaise,
          paidPaise: 0,
          status: "PENDING",
          idempotencyKey,
          description: `Monthly Rent (${input.billingPeriod}) - Bed ${stay.bed.bedCode}`,
        },
      });

      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: stay.propertyId,
          residentId: stay.residentId,
          stayId: stay.id,
          entryType: "RENT_CHARGE",
          direction: "DEBIT",
          amountPaise: stay.monthlyRentPaise,
          description: inv.description,
          referenceId: inv.id,
          createdById: input.actorId,
        },
      });

      await recordAuditLog(
        {
          organizationId: input.organizationId,
          actorId: input.actorId,
          action: "INVOICE_GENERATED",
          entityType: "Invoice",
          entityId: inv.id,
          metadata: { billingPeriod: input.billingPeriod, amountPaise: inv.amountPaise },
        },
        tx
      );
    });

    createdCount++;
  }

  return { createdCount, skippedCount, totalEvaluated: activeStays.length };
}

export interface RecordPaymentInput {
  organizationId: string;
  actorId: string;
  residentId: string;
  invoiceId?: string;
  amountPaise: number;
  method: PaymentMethod;
  referenceNo?: string;
  idempotencyKey: string;
}

/**
 * Idempotently records a payment and updates invoice & append-only ledger.
 */
export async function recordPayment(input: RecordPaymentInput) {
  if (input.amountPaise <= 0) {
    throw new ApiError(400, "Payment amount must be greater than zero", "INVALID_AMOUNT");
  }

  const existing = await prisma.payment.findUnique({
    where: { idempotencyKey: input.idempotencyKey },
  });
  if (existing) {
    return { payment: existing, duplicate: true };
  }

  const payment = await prisma.$transaction(async (tx) => {
    const resident = await tx.resident.findUnique({
      where: { id: input.residentId },
    });
    if (!resident || resident.organizationId !== input.organizationId) {
      throw new ApiError(404, "Resident not found", "NOT_FOUND");
    }

    let stayId: string | null = null;
    if (input.invoiceId) {
      const invoice = await tx.invoice.findUnique({ where: { id: input.invoiceId } });
      if (!invoice || invoice.organizationId !== input.organizationId || invoice.residentId !== resident.id) {
        throw new ApiError(404, "Invoice not found for resident", "NOT_FOUND");
      }
      if (invoice.status === "VOID") {
        throw new ApiError(409, "Cannot record payment against a voided invoice", "INVOICE_VOID");
      }

      stayId = invoice.stayId;
      const newPaid = invoice.paidPaise + input.amountPaise;
      const newStatus = newPaid >= invoice.amountPaise ? "PAID" : "PARTIAL";

      await tx.invoice.update({
        where: { id: invoice.id },
        data: { paidPaise: newPaid, status: newStatus },
      });
    }

    const createdPayment = await tx.payment.create({
      data: {
        organizationId: input.organizationId,
        propertyId: resident.propertyId,
        residentId: resident.id,
        invoiceId: input.invoiceId ?? null,
        amountPaise: input.amountPaise,
        method: input.method,
        referenceNo: input.referenceNo ?? null,
        idempotencyKey: input.idempotencyKey,
        recordedById: input.actorId,
      },
    });

    await tx.ledgerEntry.create({
      data: {
        organizationId: input.organizationId,
        propertyId: resident.propertyId,
        residentId: resident.id,
        stayId,
        entryType: "PAYMENT",
        direction: "CREDIT",
        amountPaise: input.amountPaise,
        description: `Payment via ${input.method}${input.referenceNo ? ` (${input.referenceNo})` : ""}`,
        referenceId: createdPayment.id,
        createdById: input.actorId,
      },
    });

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "PAYMENT_RECORDED",
        entityType: "Payment",
        entityId: createdPayment.id,
        metadata: {
          residentId: resident.id,
          invoiceId: input.invoiceId,
          amountPaise: input.amountPaise,
          method: input.method,
        },
      },
      tx
    );

    return createdPayment;
  });

  return { payment, duplicate: false };
}

export interface DeductionItem {
  reason: string;
  amountPaise: number;
}

export interface SettleCheckoutInput {
  organizationId: string;
  actorId: string;
  stayId: string;
  deductions: DeductionItem[];
}

/**
 * Settles checkout, itemizes deposit deductions, enforces refund <= refundable balance,
 * prevents duplicate refunds, closes stay, and releases bed to CLEANING.
 */
export async function settleCheckoutAndDeposit(input: SettleCheckoutInput) {
  return prisma.$transaction(async (tx) => {
    const stay = await tx.stayAllocation.findUnique({
      where: { id: input.stayId },
      include: { bed: true, settlement: true },
    });

    if (!stay || stay.organizationId !== input.organizationId) {
      throw new ApiError(404, "Stay allocation not found", "NOT_FOUND");
    }

    if (stay.settlement?.status === "REFUNDED") {
      throw new ApiError(409, "Deposit has already been refunded for this stay", "DUPLICATE_REFUND");
    }

    if (stay.status !== "ACTIVE" && stay.status !== "RESERVED") {
      throw new ApiError(409, "Only active or reserved stays can be checked out", "INVALID_STAY_STATE");
    }

    for (const d of input.deductions) {
      if (d.amountPaise < 0) {
        throw new ApiError(400, "Deduction amount cannot be negative", "INVALID_DEDUCTION");
      }
    }

    const deductionsPaise = input.deductions.reduce((sum, d) => sum + d.amountPaise, 0);
    if (deductionsPaise > stay.depositPaise) {
      throw new ApiError(
        400,
        `Total deductions (${deductionsPaise}) exceed held deposit (${stay.depositPaise})`,
        "DEDUCTION_EXCEEDS_DEPOSIT"
      );
    }

    const refundablePaise = stay.depositPaise - deductionsPaise;
    const now = new Date();

    const settlement = await tx.depositSettlement.create({
      data: {
        organizationId: input.organizationId,
        propertyId: stay.propertyId,
        residentId: stay.residentId,
        stayId: stay.id,
        depositHeldPaise: stay.depositPaise,
        deductionsPaise,
        deductionBreakdown: input.deductions.map((d) => ({
          reason: d.reason,
          amountPaise: d.amountPaise,
        })),
        refundablePaise,
        refundedPaise: refundablePaise,
        status: "REFUNDED",
        approvedById: input.actorId,
        settledAt: now,
      },
    });

    if (deductionsPaise > 0) {
      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: stay.propertyId,
          residentId: stay.residentId,
          stayId: stay.id,
          entryType: "DEPOSIT_DEDUCTION",
          direction: "DEBIT",
          amountPaise: deductionsPaise,
          description: `Checkout deductions (${input.deductions.map((d) => d.reason).join(", ")})`,
          referenceId: settlement.id,
          createdById: input.actorId,
        },
      });
    }

    if (refundablePaise > 0) {
      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: stay.propertyId,
          residentId: stay.residentId,
          stayId: stay.id,
          entryType: "DEPOSIT_REFUND",
          direction: "DEBIT",
          amountPaise: refundablePaise,
          description: "Security deposit refund settled at checkout",
          referenceId: settlement.id,
          createdById: input.actorId,
        },
      });
    }

    await tx.stayAllocation.update({
      where: { id: stay.id },
      data: {
        status: "CLOSED",
        actualExitDate: now,
      },
    });

    await tx.resident.update({
      where: { id: stay.residentId },
      data: { status: "CHECKED_OUT" },
    });

    await tx.bed.update({
      where: { id: stay.bedId },
      data: { status: "CLEANING" },
    });

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "CHECKOUT_SETTLED",
        entityType: "DepositSettlement",
        entityId: settlement.id,
        metadata: {
          stayId: stay.id,
          depositHeldPaise: stay.depositPaise,
          deductionsPaise,
          refundablePaise,
        },
      },
      tx
    );

    return settlement;
  });
}
