import { Prisma, type PaymentMethod } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { ApiError } from "@/lib/api-error";
import { recordAuditLog } from "@/lib/audit";

export interface GenerateInvoicesInput {
  organizationId: string;
  actorId: string;
  propertyId?: string;
  billingPeriod: string; // e.g. "2026-12"
  dueDate: Date;
  defaultDiscountPaise?: number;
}

function getBillingPeriodBounds(billingPeriod: string) {
  const match = /^(\d{4})-(\d{2})$/.exec(billingPeriod);
  if (!match) {
    throw new ApiError(400, "billingPeriod must be in YYYY-MM format", "INVALID_BILLING_PERIOD");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) {
    throw new ApiError(400, "Invalid month in billingPeriod", "INVALID_BILLING_PERIOD");
  }
  const periodStart = new Date(Date.UTC(year, month - 1, 1, 0, 0, 0, 0));
  const periodEnd = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));
  const totalDaysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return { periodStart, periodEnd, totalDaysInMonth };
}

/**
 * Idempotently & concurrently-safely generates monthly rent invoices for all ACTIVE stays.
 * Supports mid-month check-in proration and optional concessions.
 * Concurrent runs handle P2002 unique conflicts cleanly by skipping instead of failing.
 */
export async function generateMonthlyInvoices(input: GenerateInvoicesInput) {
  const { periodStart, periodEnd, totalDaysInMonth } = getBillingPeriodBounds(input.billingPeriod);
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
    if (stay.checkInDate > periodEnd) {
      skippedCount++;
      continue;
    }

    const idempotencyKey = `INV:${stay.id}:${input.billingPeriod}`;
    const existing = await prisma.invoice.findUnique({ where: { idempotencyKey } });
    if (existing) {
      skippedCount++;
      continue;
    }

    let prorationDays = totalDaysInMonth;
    if (stay.checkInDate > periodStart) {
      const checkInDay = stay.checkInDate.getUTCDate();
      prorationDays = Math.max(1, totalDaysInMonth - checkInDay + 1);
    }

    const baseAmountPaise =
      prorationDays < totalDaysInMonth
        ? Math.round((stay.monthlyRentPaise * prorationDays) / totalDaysInMonth)
        : stay.monthlyRentPaise;

    const discountPaise = Math.min(baseAmountPaise, Math.max(0, input.defaultDiscountPaise ?? 0));
    const finalAmountPaise = Math.max(0, baseAmountPaise - discountPaise);

    try {
      await prisma.$transaction(async (tx) => {
        const inv = await tx.invoice.create({
          data: {
            organizationId: input.organizationId,
            propertyId: stay.propertyId,
            residentId: stay.residentId,
            stayId: stay.id,
            billingPeriod: input.billingPeriod,
            dueDate: input.dueDate,
            baseAmountPaise,
            discountPaise,
            lateFeePaise: 0,
            prorationDays,
            totalDaysInMonth,
            amountPaise: finalAmountPaise,
            paidPaise: 0,
            status: finalAmountPaise === 0 ? "PAID" : "PENDING",
            idempotencyKey,
            description:
              prorationDays < totalDaysInMonth
                ? `Prorated Rent (${input.billingPeriod}, ${prorationDays}/${totalDaysInMonth}d) - Bed ${stay.bed.bedCode}`
                : `Monthly Rent (${input.billingPeriod}) - Bed ${stay.bed.bedCode}`,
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
            amountPaise: baseAmountPaise,
            description: inv.description,
            referenceId: inv.id,
            createdById: input.actorId,
          },
        });

        if (discountPaise > 0) {
          await tx.ledgerEntry.create({
            data: {
              organizationId: input.organizationId,
              propertyId: stay.propertyId,
              residentId: stay.residentId,
              stayId: stay.id,
              entryType: "DISCOUNT",
              direction: "CREDIT",
              amountPaise: discountPaise,
              description: `Concession applied on ${inv.billingPeriod} rent`,
              referenceId: inv.id,
              createdById: input.actorId,
            },
          });
        }

        await recordAuditLog(
          {
            organizationId: input.organizationId,
            actorId: input.actorId,
            action: "INVOICE_GENERATED",
            entityType: "Invoice",
            entityId: inv.id,
            metadata: {
              billingPeriod: input.billingPeriod,
              baseAmountPaise,
              discountPaise,
              prorationDays,
              totalDaysInMonth,
              amountPaise: inv.amountPaise,
            },
          },
          tx
        );
      });

      createdCount++;
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
        // Concurrent generation run won the race for this idempotencyKey
        skippedCount++;
        continue;
      }
      throw err;
    }
  }

  return { createdCount, skippedCount, totalEvaluated: activeStays.length };
}

export interface ApplyDiscountInput {
  organizationId: string;
  actorId: string;
  invoiceId: string;
  discountPaise: number;
  reason: string;
}

export async function applyInvoiceDiscount(input: ApplyDiscountInput) {
  if (input.discountPaise <= 0) {
    throw new ApiError(400, "Discount must be greater than zero", "INVALID_AMOUNT");
  }

  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<
      { id: string; organizationId: string; propertyId: string; residentId: string; stayId: string; amountPaise: number; paidPaise: number; discountPaise: number; status: string }[]
    >`SELECT id, "organizationId", "propertyId", "residentId", "stayId", "amountPaise", "paidPaise", "discountPaise", status::text FROM "Invoice" WHERE id = ${input.invoiceId} FOR UPDATE`;

    const invoice = locked[0];
    if (!invoice || invoice.organizationId !== input.organizationId) {
      throw new ApiError(404, "Invoice not found", "NOT_FOUND");
    }
    if (invoice.status === "VOID") {
      throw new ApiError(409, "Cannot discount a voided invoice", "INVOICE_VOID");
    }
    const remaining = Math.max(0, invoice.amountPaise - invoice.paidPaise);
    if (input.discountPaise > remaining) {
      throw new ApiError(400, "Discount exceeds remaining unpaid invoice balance", "DISCOUNT_EXCEEDS_BALANCE");
    }

    const newAmount = invoice.amountPaise - input.discountPaise;
    const newStatus = invoice.paidPaise >= newAmount ? "PAID" : invoice.paidPaise > 0 ? "PARTIAL" : "PENDING";

    const updated = await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        discountPaise: invoice.discountPaise + input.discountPaise,
        amountPaise: newAmount,
        status: newStatus,
      },
    });

    await tx.ledgerEntry.create({
      data: {
        organizationId: input.organizationId,
        propertyId: invoice.propertyId,
        residentId: invoice.residentId,
        stayId: invoice.stayId,
        entryType: "DISCOUNT",
        direction: "CREDIT",
        amountPaise: input.discountPaise,
        description: `Concession: ${input.reason}`,
        referenceId: invoice.id,
        createdById: input.actorId,
      },
    });

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: "INVOICE_DISCOUNT_APPLIED",
        entityType: "Invoice",
        entityId: invoice.id,
        metadata: { discountPaise: input.discountPaise, reason: input.reason },
      },
      tx
    );

    return updated;
  });
}

export interface ApplyLateFeesInput {
  organizationId: string;
  actorId: string;
  propertyId?: string;
  billingPeriod?: string;
  feePaise: number;
  asOfDate?: Date;
}

export async function applyLateFees(input: ApplyLateFeesInput) {
  if (input.feePaise <= 0) {
    throw new ApiError(400, "Late fee must be greater than zero", "INVALID_AMOUNT");
  }
  const cutoff = input.asOfDate ?? new Date();

  const overdue = await prisma.invoice.findMany({
    where: {
      organizationId: input.organizationId,
      ...(input.propertyId ? { propertyId: input.propertyId } : {}),
      ...(input.billingPeriod ? { billingPeriod: input.billingPeriod } : {}),
      status: { in: ["PENDING", "PARTIAL"] },
      dueDate: { lt: cutoff },
      lateFeePaise: 0,
    },
    select: { id: true },
  });

  let appliedCount = 0;
  for (const row of overdue) {
    await prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<
        { id: string; propertyId: string; residentId: string; stayId: string; amountPaise: number; paidPaise: number; lateFeePaise: number; status: string }[]
      >`SELECT id, "propertyId", "residentId", "stayId", "amountPaise", "paidPaise", "lateFeePaise", status::text FROM "Invoice" WHERE id = ${row.id} FOR UPDATE`;
      const inv = locked[0];
      if (!inv || inv.lateFeePaise > 0 || (inv.status !== "PENDING" && inv.status !== "PARTIAL")) {
        return;
      }

      const newAmount = inv.amountPaise + input.feePaise;
      const newStatus = inv.paidPaise > 0 ? "PARTIAL" : "PENDING";

      await tx.invoice.update({
        where: { id: inv.id },
        data: {
          lateFeePaise: input.feePaise,
          amountPaise: newAmount,
          status: newStatus,
        },
      });

      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: inv.propertyId,
          residentId: inv.residentId,
          stayId: inv.stayId,
          entryType: "LATE_FEE",
          direction: "DEBIT",
          amountPaise: input.feePaise,
          description: "Late payment fee applied",
          referenceId: inv.id,
          createdById: input.actorId,
        },
      });

      await recordAuditLog(
        {
          organizationId: input.organizationId,
          actorId: input.actorId,
          action: "LATE_FEE_APPLIED",
          entityType: "Invoice",
          entityId: inv.id,
          metadata: { feePaise: input.feePaise },
        },
        tx
      );

      appliedCount++;
    });
  }

  return { appliedCount, evaluatedCount: overdue.length };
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
 * Idempotently & concurrently-safely records a payment, updates invoice with row locking (FOR UPDATE),
 * handles overpayment as resident creditBalancePaise, generates receiptNumber, and appends ledger.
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

  try {
    const payment = await prisma.$transaction(async (tx) => {
      const resident = await tx.resident.findUnique({
        where: { id: input.residentId },
      });
      if (!resident || resident.organizationId !== input.organizationId) {
        throw new ApiError(404, "Resident not found", "NOT_FOUND");
      }

      let stayId: string | null = null;
      let excessCreditPaise = 0;

      if (input.invoiceId) {
        // Row-level lock prevents concurrent payments from overwriting each other's paidPaise
        const locked = await tx.$queryRaw<
          { id: string; organizationId: string; residentId: string; stayId: string; amountPaise: number; paidPaise: number; status: string }[]
        >`SELECT id, "organizationId", "residentId", "stayId", "amountPaise", "paidPaise", status::text FROM "Invoice" WHERE id = ${input.invoiceId} FOR UPDATE`;

        const invoice = locked[0];
        if (!invoice || invoice.organizationId !== input.organizationId || invoice.residentId !== resident.id) {
          throw new ApiError(404, "Invoice not found for resident", "NOT_FOUND");
        }
        if (invoice.status === "VOID") {
          throw new ApiError(409, "Cannot record payment against a voided invoice", "INVOICE_VOID");
        }

        stayId = invoice.stayId;
        const remaining = Math.max(0, invoice.amountPaise - invoice.paidPaise);
        const appliedToInvoice = Math.min(input.amountPaise, remaining);
        excessCreditPaise = input.amountPaise - appliedToInvoice;

        const newPaid = invoice.paidPaise + appliedToInvoice;
        const newStatus = newPaid >= invoice.amountPaise ? "PAID" : "PARTIAL";

        await tx.invoice.update({
          where: { id: invoice.id },
          data: { paidPaise: newPaid, status: newStatus },
        });
      } else {
        excessCreditPaise = input.amountPaise;
      }

      const now = new Date();
      const receiptNumber = `RCPT-${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}-${Math.random()
        .toString(36)
        .slice(2, 8)
        .toUpperCase()}`;

      const createdPayment = await tx.payment.create({
        data: {
          organizationId: input.organizationId,
          propertyId: resident.propertyId,
          residentId: resident.id,
          invoiceId: input.invoiceId ?? null,
          amountPaise: input.amountPaise,
          excessCreditPaise,
          method: input.method,
          referenceNo: input.referenceNo ?? null,
          receiptNumber,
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
          description: `Payment via ${input.method}${input.referenceNo ? ` (${input.referenceNo})` : ""} [${receiptNumber}]`,
          referenceId: createdPayment.id,
          createdById: input.actorId,
        },
      });

      if (excessCreditPaise > 0) {
        await tx.resident.update({
          where: { id: resident.id },
          data: { creditBalancePaise: { increment: excessCreditPaise } },
        });
      }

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
            excessCreditPaise,
            receiptNumber,
            method: input.method,
          },
        },
        tx
      );

      return createdPayment;
    });

    return { payment, duplicate: false };
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      const winner = await prisma.payment.findUnique({
        where: { idempotencyKey: input.idempotencyKey },
      });
      if (winner) {
        return { payment: winner, duplicate: true };
      }
    }
    throw err;
  }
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
  requireApproval?: boolean;
  enforceNoticePeriod?: boolean;
  waiveNoticePeriod?: boolean;
}

/**
 * Settles checkout:
 * - Optionally enforces notice period from OrganizationPolicy.
 * - Nets unpaid invoices (outstanding dues) against security deposit and marks netted invoices PAID/PARTIAL.
 * - Creates DepositSettlement in DRAFT + Maker-Checker ApprovalRequest (when requireApproval is true),
 *   or REFUNDED immediately when requireApproval is false.
 */
export async function settleCheckoutAndDeposit(input: SettleCheckoutInput) {
  const requireApproval = input.requireApproval ?? false;
  const enforceNotice = input.enforceNoticePeriod ?? false;

  return prisma.$transaction(async (tx) => {
    const stay = await tx.stayAllocation.findUnique({
      where: { id: input.stayId },
      include: { bed: true, settlement: true },
    });

    if (!stay || stay.organizationId !== input.organizationId) {
      throw new ApiError(404, "Stay allocation not found", "NOT_FOUND");
    }

    if (stay.settlement) {
      if (stay.settlement.status === "REFUNDED") {
        throw new ApiError(409, "Deposit has already been refunded for this stay", "DUPLICATE_REFUND");
      }
      throw new ApiError(409, "Checkout settlement already initiated and awaiting approval", "SETTLEMENT_EXISTS");
    }

    if (stay.status !== "ACTIVE" && stay.status !== "RESERVED") {
      throw new ApiError(409, "Only active or reserved stays can be checked out", "INVALID_STAY_STATE");
    }

    const now = new Date();
    const policy = await tx.organizationPolicy.findUnique({
      where: { organizationId: input.organizationId },
    });
    const requiredNoticeDays = policy?.noticePeriodDays ?? 30;
    let noticeShortfallDays = 0;

    if (stay.noticeDate) {
      const daysServed = Math.max(
        0,
        Math.floor((now.getTime() - stay.noticeDate.getTime()) / (24 * 60 * 60 * 1000))
      );
      noticeShortfallDays = Math.max(0, requiredNoticeDays - daysServed);
    } else {
      noticeShortfallDays = requiredNoticeDays;
    }

    if (enforceNotice && !input.waiveNoticePeriod && noticeShortfallDays > 0) {
      throw new ApiError(
        400,
        `Notice period not met (${noticeShortfallDays} day(s) short of ${requiredNoticeDays}-day policy). Record notice first or waive notice.`,
        "NOTICE_PERIOD_NOT_MET"
      );
    }

    for (const d of input.deductions) {
      if (d.amountPaise < 0) {
        throw new ApiError(400, "Deduction amount cannot be negative", "INVALID_DEDUCTION");
      }
    }

    const openInvoices = await tx.invoice.findMany({
      where: {
        organizationId: input.organizationId,
        residentId: stay.residentId,
        status: { in: ["PENDING", "PARTIAL"] },
      },
      orderBy: { dueDate: "asc" },
    });

    const outstandingDuesPaise = openInvoices.reduce(
      (sum, inv) => sum + Math.max(0, inv.amountPaise - inv.paidPaise),
      0
    );

    const manualDeductionsPaise = input.deductions.reduce((sum, d) => sum + d.amountPaise, 0);
    const totalDeductionsPaise = manualDeductionsPaise + outstandingDuesPaise;

    if (totalDeductionsPaise > stay.depositPaise) {
      throw new ApiError(
        400,
        `Total deductions (${totalDeductionsPaise}, including ${outstandingDuesPaise} outstanding dues) exceed held deposit (${stay.depositPaise})`,
        "DEDUCTION_EXCEEDS_DEPOSIT"
      );
    }

    // Net open invoices against deposit
    for (const inv of openInvoices) {
      const due = Math.max(0, inv.amountPaise - inv.paidPaise);
      if (due > 0) {
        await tx.invoice.update({
          where: { id: inv.id },
          data: { paidPaise: inv.amountPaise, status: "PAID" },
        });
      }
    }

    const refundablePaise = stay.depositPaise - totalDeductionsPaise;
    const breakdown = [
      ...input.deductions.map((d) => ({ reason: d.reason, amountPaise: d.amountPaise })),
      ...(outstandingDuesPaise > 0
        ? [{ reason: "Outstanding dues netted at checkout", amountPaise: outstandingDuesPaise }]
        : []),
    ];

    const settlement = await tx.depositSettlement.create({
      data: {
        organizationId: input.organizationId,
        propertyId: stay.propertyId,
        residentId: stay.residentId,
        stayId: stay.id,
        depositHeldPaise: stay.depositPaise,
        outstandingDuesPaise,
        deductionsPaise: totalDeductionsPaise,
        deductionBreakdown: breakdown,
        refundablePaise,
        refundedPaise: requireApproval ? 0 : refundablePaise,
        noticeShortfallDays,
        status: requireApproval ? "DRAFT" : "REFUNDED",
        approvedById: requireApproval ? null : input.actorId,
        settledAt: requireApproval ? null : now,
      },
    });

    let approvalRequestId: string | null = null;
    if (requireApproval && refundablePaise > 0) {
      const approval = await tx.approvalRequest.create({
        data: {
          organizationId: input.organizationId,
          requestType: "REFUND",
          entityId: settlement.id,
          amountPaise: refundablePaise,
          reason: `Checkout deposit refund for stay ${stay.id}`,
          requestedById: input.actorId,
          status: "PENDING",
        },
      });
      approvalRequestId = approval.id;
      await tx.depositSettlement.update({
        where: { id: settlement.id },
        data: { approvalRequestId: approval.id },
      });
    } else if (requireApproval && refundablePaise === 0) {
      // Zero refund requires no payout approval; mark REFUNDED with 0 payout
      await tx.depositSettlement.update({
        where: { id: settlement.id },
        data: { status: "REFUNDED", approvedById: input.actorId, settledAt: now },
      });
    }

    if (totalDeductionsPaise > 0) {
      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: stay.propertyId,
          residentId: stay.residentId,
          stayId: stay.id,
          entryType: "DEPOSIT_DEDUCTION",
          direction: "DEBIT",
          amountPaise: totalDeductionsPaise,
          description: `Checkout deductions (${breakdown.map((d) => d.reason).join(", ")})`,
          referenceId: settlement.id,
          createdById: input.actorId,
        },
      });
    }

    if (!requireApproval && refundablePaise > 0) {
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
        action: requireApproval ? "CHECKOUT_INITIATED" : "CHECKOUT_SETTLED",
        entityType: "DepositSettlement",
        entityId: settlement.id,
        metadata: {
          stayId: stay.id,
          depositHeldPaise: stay.depositPaise,
          outstandingDuesPaise,
          deductionsPaise: totalDeductionsPaise,
          refundablePaise,
          approvalRequestId,
        },
      },
      tx
    );

    return { ...settlement, approvalRequestId };
  });
}

/**
 * Completes a pending DepositSettlement refund after Maker-Checker approval.
 */
export async function finalizeDepositRefund(input: {
  organizationId: string;
  settlementId: string;
  approvedById: string;
}) {
  return prisma.$transaction(async (tx) => {
    const settlement = await tx.depositSettlement.findUnique({
      where: { id: input.settlementId },
    });
    if (!settlement || settlement.organizationId !== input.organizationId) {
      throw new ApiError(404, "Settlement not found", "NOT_FOUND");
    }
    if (settlement.status === "REFUNDED") {
      throw new ApiError(409, "Deposit has already been refunded", "DUPLICATE_REFUND");
    }

    const now = new Date();
    const updated = await tx.depositSettlement.update({
      where: { id: settlement.id },
      data: {
        status: "REFUNDED",
        refundedPaise: settlement.refundablePaise,
        approvedById: input.approvedById,
        settledAt: now,
      },
    });

    if (settlement.refundablePaise > 0) {
      await tx.ledgerEntry.create({
        data: {
          organizationId: input.organizationId,
          propertyId: settlement.propertyId,
          residentId: settlement.residentId,
          stayId: settlement.stayId,
          entryType: "DEPOSIT_REFUND",
          direction: "DEBIT",
          amountPaise: settlement.refundablePaise,
          description: "Security deposit refund approved & settled",
          referenceId: settlement.id,
          createdById: input.approvedById,
        },
      });
    }

    await recordAuditLog(
      {
        organizationId: input.organizationId,
        actorId: input.approvedById,
        action: "DEPOSIT_REFUND_APPROVED",
        entityType: "DepositSettlement",
        entityId: settlement.id,
        metadata: { refundedPaise: settlement.refundablePaise },
      },
      tx
    );

    return updated;
  });
}
