"use client";

import React, { useEffect, useState, useCallback } from "react";
import { formatINR, rupeesToPaise } from "@/lib/currency";
import { TableSkeleton } from "@/components/Skeleton";
import { FormField, inputTone } from "@/components/FormField";
import { Modal } from "@/components/Modal";
import { LoadingButton } from "@/components/LoadingButton";
import {
  paymentFormSchema,
  checkoutFormSchema,
  expenseFormSchema,
  validateWithZod,
  type FieldErrors,
} from "@/lib/validations";
import { ReceiptIndianRupee, CalendarPlus, CheckCircle2, LogOut, Wallet, Download, AlertTriangle } from "lucide-react";

interface InvoiceItem {
  id: string;
  billingPeriod: string;
  dueDate: string;
  amountPaise: number;
  paidPaise: number;
  status: "PENDING" | "PARTIAL" | "PAID" | "VOID";
  description: string;
  resident: { id: string; fullName: string; phone: string };
  property: { id: string; name: string };
}

interface LedgerItem {
  id: string;
  entryType: string;
  direction: "DEBIT" | "CREDIT";
  amountPaise: number;
  description: string;
  createdAt: string;
  resident: { id: string; fullName: string };
}

interface ActiveResident {
  id: string;
  fullName: string;
  stays: { id: string; depositPaise?: number; bed: { bedCode: string } }[];
}

interface ExpenseItem {
  id: string;
  category: string;
  vendor: string;
  amountPaise: number;
  description: string;
  incurredAt: string;
  property: { name: string };
}

interface PaymentItem {
  id: string;
  amountPaise: number;
  excessCreditPaise: number;
  method: string;
  referenceNo: string | null;
  receiptNumber: string | null;
  paidAt: string;
  resident: { id: string; fullName: string };
  invoice: { id: string; billingPeriod: string } | null;
}

export default function BillingPage() {
  const [tab, setTab] = useState<"invoices" | "payments" | "ledger" | "checkout" | "expenses">("invoices");
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [payments, setPayments] = useState<PaymentItem[]>([]);
  const [ledger, setLedger] = useState<LedgerItem[]>([]);
  const [residents, setResidents] = useState<ActiveResident[]>([]);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [properties, setProperties] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [payErrors, setPayErrors] = useState<FieldErrors>({});
  const [checkoutErrors, setCheckoutErrors] = useState<FieldErrors>({});
  const [expenseErrors, setExpenseErrors] = useState<FieldErrors>({});
  const [generating, setGenerating] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [billingPeriod, setBillingPeriod] = useState("2026-12");

  const [payTarget, setPayTarget] = useState<InvoiceItem | null>(null);
  const [payIdempotencyKey, setPayIdempotencyKey] = useState("");
  const [payAmountRupees, setPayAmountRupees] = useState(0);
  const [payMethod, setPayMethod] = useState<"UPI" | "CASH" | "BANK_TRANSFER" | "CARD">("UPI");
  const [payRef, setPayRef] = useState("");
  const [applyingLateFees, setApplyingLateFees] = useState(false);
  const [discountTarget, setDiscountTarget] = useState<InvoiceItem | null>(null);
  const [discountRupees, setDiscountRupees] = useState(0);
  const [discountReason, setDiscountReason] = useState("Concession");

  const [checkoutStayId, setCheckoutStayId] = useState("");
  const [deductionReason, setDeductionReason] = useState("Room cleaning & minor repair");
  const [deductionRupees, setDeductionRupees] = useState(0);
  const [waiveNoticePeriod, setWaiveNoticePeriod] = useState(false);

  const [expPropId, setExpPropId] = useState("");
  const [expCategory, setExpCategory] = useState("Utilities");
  const [expVendor, setExpVendor] = useState("");
  const [expAmount, setExpAmount] = useState(0);
  const [expDesc, setExpDesc] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [invRes, payRes, ledRes, resRes, expRes, propRes] = await Promise.all([
        fetch("/api/invoices"),
        fetch("/api/payments"),
        fetch("/api/ledger"),
        fetch("/api/residents?status=ACTIVE"),
        fetch("/api/expenses"),
        fetch("/api/properties"),
      ]);

      if (invRes.ok) setInvoices((await invRes.json()).invoices);
      if (payRes.ok) setPayments((await payRes.json()).payments);
      if (ledRes.ok) setLedger((await ledRes.json()).entries);
      if (resRes.ok) setResidents((await resRes.json()).residents);
      if (expRes.ok) setExpenses((await expRes.json()).expenses);
      if (propRes.ok) {
        const p = await propRes.json();
        setProperties(p.properties);
        if (p.properties.length > 0 && !expPropId) setExpPropId(p.properties[0].id);
      }
    } finally {
      setLoading(false);
    }
  }, [expPropId]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleGenerateInvoices() {
    setError("");
    setSuccessMsg("");
    setGenerating(true);
    try {
      const res = await fetch("/api/invoices/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ billingPeriod }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to generate invoices");
        return;
      }
      setSuccessMsg(
        `Billing cycle ${billingPeriod}: ${data.createdCount} invoice(s) created, ${data.skippedCount} already existed (idempotent).`
      );
      await loadAll();
    } finally {
      setGenerating(false);
    }
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    setError("");
    const parsed = validateWithZod(paymentFormSchema, {
      amountRupees: payAmountRupees,
      method: payMethod,
      referenceNo: payRef,
    });
    if (!parsed.success) {
      setPayErrors(parsed.fieldErrors);
      return;
    }
    setPayErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          residentId: payTarget.resident.id,
          invoiceId: payTarget.id,
          amountPaise: rupeesToPaise(parsed.data.amountRupees),
          method: parsed.data.method,
          referenceNo: parsed.data.referenceNo || undefined,
          idempotencyKey: payIdempotencyKey || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Payment recording failed");
        return;
      }
      setPayTarget(null);
      setPayIdempotencyKey("");
      setPayRef("");
      setSuccessMsg(
        data.duplicate
          ? "Duplicate submission prevented — original payment preserved."
          : data.payment?.excessCreditPaise > 0
          ? `Payment recorded! Excess ${formatINR(data.payment.excessCreditPaise)} saved as resident credit.`
          : "Payment recorded and ledger updated."
      );
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApplyDiscount(e: React.FormEvent) {
    e.preventDefault();
    if (!discountTarget || discountRupees <= 0) return;
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch(`/api/invoices/${discountTarget.id}/discount`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          discountPaise: rupeesToPaise(discountRupees),
          reason: discountReason,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to apply discount");
        return;
      }
      setDiscountTarget(null);
      setDiscountRupees(0);
      setSuccessMsg("Discount applied and ledger updated.");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApplyLateFees() {
    setError("");
    setSuccessMsg("");
    setApplyingLateFees(true);
    try {
      const res = await fetch("/api/invoices/late-fees", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ billingPeriod, feePaise: 25000 }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to apply late fees");
        return;
      }
      setSuccessMsg(`Late fees (₹250) applied to ${data.appliedCount} overdue invoice(s).`);
      await loadAll();
    } finally {
      setApplyingLateFees(false);
    }
  }

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = validateWithZod(checkoutFormSchema, {
      stayId: checkoutStayId,
      deductionReason,
      deductionRupees,
    });
    if (!parsed.success) {
      setCheckoutErrors(parsed.fieldErrors);
      return;
    }
    setCheckoutErrors({});
    setSubmitting(true);
    try {
      const deductions =
        parsed.data.deductionRupees > 0
          ? [
              {
                reason: parsed.data.deductionReason,
                amountPaise: rupeesToPaise(parsed.data.deductionRupees),
              },
            ]
          : [];

      const res = await fetch(`/api/stays/${parsed.data.stayId}/checkout`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deductions, waiveNoticePeriod, requireApproval: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Checkout settlement failed");
        return;
      }
      setCheckoutStayId("");
      setDeductionRupees(0);
      setWaiveNoticePeriod(false);
      setSuccessMsg(
        `Checkout initiated! Held: ${formatINR(data.settlement.depositHeldPaise)}, Deductions & Dues: ${formatINR(
          data.settlement.deductionsPaise
        )}, Refundable: ${formatINR(data.settlement.refundablePaise)} (${
          data.settlement.status === "DRAFT" ? "Awaiting Maker-Checker approval in Governance" : "Settled"
        }).`
      );
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateExpense(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = validateWithZod(expenseFormSchema, {
      propertyId: expPropId,
      category: expCategory,
      vendor: expVendor,
      amountRupees: expAmount,
      description: expDesc,
    });
    if (!parsed.success) {
      setExpenseErrors(parsed.fieldErrors);
      return;
    }
    setExpenseErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId: parsed.data.propertyId,
          category: parsed.data.category,
          vendor: parsed.data.vendor,
          amountPaise: rupeesToPaise(parsed.data.amountRupees),
          description: parsed.data.description,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to record expense");
        return;
      }
      setExpVendor("");
      setExpAmount(0);
      setExpDesc("");
      setSuccessMsg("Expense recorded.");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Billing, Ledger & Deposit Settlement
          </h1>
          <p className="text-sm text-zinc-500">
            Idempotent monthly invoicing, partial payments, append-only ledger, and deposit refunds.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="month"
            value={billingPeriod}
            onChange={(e) => setBillingPeriod(e.target.value)}
            className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900 bg-white"
          />
          <LoadingButton
            loading={generating}
            loadingText="Generating..."
            onClick={handleGenerateInvoices}
            className="px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg shadow-2xs"
          >
            {!generating && <CalendarPlus className="w-4 h-4" />}
            Run Billing Cycle
          </LoadingButton>
          <LoadingButton
            loading={applyingLateFees}
            loadingText="Applying..."
            onClick={handleApplyLateFees}
            className="px-3.5 py-2 bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-800 text-sm font-medium rounded-lg shadow-2xs"
          >
            {!applyingLateFees && <AlertTriangle className="w-4 h-4 text-amber-600" />}
            Apply Late Fees
          </LoadingButton>
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {successMsg}
        </div>
      )}

      <div className="flex gap-2 border-b border-zinc-200 mb-5 overflow-x-auto">
        {[
          { id: "invoices", label: "Invoices" },
          { id: "payments", label: "Payments & Receipts" },
          { id: "ledger", label: "Append-Only Ledger" },
          { id: "checkout", label: "Checkout & Deposit Settlement" },
          { id: "expenses", label: "Property Expenses" },
        ].map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id as typeof tab)}
            className={`px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap transition ${
              tab === t.id
                ? "border-zinc-950 text-zinc-950"
                : "border-transparent text-zinc-500 hover:text-zinc-900"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <Modal
        open={Boolean(payTarget)}
        onClose={() => {
          setPayTarget(null);
          setPayErrors({});
        }}
        title={payTarget ? `Record Payment — ${payTarget.resident.fullName}` : "Record Payment"}
        description={
          payTarget
            ? `Period: ${payTarget.billingPeriod} • Remaining Due: ${formatINR(
                payTarget.amountPaise - payTarget.paidPaise
              )}`
            : undefined
        }
        maxWidthClass="max-w-md"
      >
        <form noValidate onSubmit={handleRecordPayment} className="space-y-4">
          <FormField label="Amount (₹)" required error={payErrors.amountRupees}>
            <input
              type="number"
              value={payAmountRupees}
              onChange={(e) => setPayAmountRupees(Number(e.target.value))}
              className={`w-full px-3 py-2 bg-white border rounded-lg text-sm text-zinc-900 ${inputTone(
                payErrors.amountRupees
              )}`}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3 items-start">
            <FormField label="Payment Method" required>
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-lg text-sm text-zinc-900"
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="CARD">Card</option>
              </select>
            </FormField>
            <FormField label="UTR / Reference" error={payErrors.referenceNo}>
              <input
                placeholder="Optional ref no."
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-lg text-sm text-zinc-900"
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setPayTarget(null);
                setPayErrors({});
              }}
              className="px-4 py-2 text-sm text-zinc-600 hover:text-zinc-900"
            >
              Cancel
            </button>
            <LoadingButton
              type="submit"
              loading={submitting}
              loadingText="Saving..."
              className="px-5 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg"
            >
              Save Payment
            </LoadingButton>
          </div>
        </form>
      </Modal>

      {loading ? (
        <TableSkeleton rows={5} cols={6} />
      ) : (
        <>
          {tab === "invoices" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Resident</th>
                    <th className="px-4 py-3">Period</th>
                    <th className="px-4 py-3">Total</th>
                    <th className="px-4 py-3">Paid</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {invoices.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-4 py-8 text-center text-zinc-500">
                        No invoices yet. Click &ldquo;Run Billing Cycle&rdquo; above to generate rent invoices.
                      </td>
                    </tr>
                  ) : (
                    invoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-zinc-50/70">
                        <td className="px-4 py-3.5">
                          <p className="font-medium text-zinc-900">{inv.resident.fullName}</p>
                          <p className="text-xs text-zinc-500">{inv.description}</p>
                        </td>
                        <td className="px-4 py-3.5 text-zinc-700">{inv.billingPeriod}</td>
                        <td className="px-4 py-3.5 font-medium text-zinc-900">{formatINR(inv.amountPaise)}</td>
                        <td className="px-4 py-3.5 text-emerald-700">{formatINR(inv.paidPaise)}</td>
                        <td className="px-4 py-3.5">
                          <span
                            className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                              inv.status === "PAID"
                                ? "bg-emerald-50 text-emerald-700"
                                : inv.status === "PARTIAL"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {inv.status}
                          </span>
                        </td>
                        <td className="px-4 py-3.5 text-right">
                          {inv.status !== "PAID" && inv.status !== "VOID" && (
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                onClick={() => {
                                  setDiscountTarget(inv);
                                  setDiscountRupees(0);
                                  setDiscountReason("Concession");
                                }}
                                className="inline-flex items-center gap-1 text-xs px-2.5 py-1.5 rounded-md border border-zinc-200 text-zinc-700 hover:bg-zinc-50 font-medium"
                              >
                                Discount
                              </button>
                              <button
                                onClick={() => {
                                  setPayTarget(inv);
                                  setPayIdempotencyKey(
                                    typeof crypto !== "undefined" && crypto.randomUUID
                                      ? crypto.randomUUID()
                                      : `PAY-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
                                  );
                                  setPayErrors({});
                                  setPayAmountRupees((inv.amountPaise - inv.paidPaise) / 100);
                                }}
                                className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-md bg-zinc-950 text-white hover:bg-zinc-800 font-medium"
                              >
                                <ReceiptIndianRupee className="w-3.5 h-3.5" /> Record Payment
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "payments" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Receipt #</th>
                    <th className="px-4 py-3">Resident</th>
                    <th className="px-4 py-3">Method</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3 text-right">Receipt</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                        No payments recorded yet.
                      </td>
                    </tr>
                  ) : (
                    payments.map((p) => (
                      <tr key={p.id} className="hover:bg-zinc-50/70">
                        <td className="px-4 py-3 font-mono text-xs text-zinc-700">
                          {p.receiptNumber || p.id.slice(-8).toUpperCase()}
                        </td>
                        <td className="px-4 py-3 font-medium text-zinc-900">{p.resident.fullName}</td>
                        <td className="px-4 py-3 text-zinc-600">{p.method}</td>
                        <td className="px-4 py-3 font-semibold text-emerald-700">
                          {formatINR(p.amountPaise)}
                          {p.excessCreditPaise > 0 && (
                            <span className="ml-1.5 text-[11px] font-normal text-zinc-500">
                              (+{formatINR(p.excessCreditPaise)} credit)
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <a
                            href={`/api/payments/${p.id}/receipt`}
                            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded border border-zinc-200 hover:bg-zinc-50 text-zinc-800 font-medium"
                          >
                            <Download className="w-3.5 h-3.5" /> Download
                          </a>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === "ledger" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Resident</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Description</th>
                    <th className="px-4 py-3 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {ledger.map((e) => (
                    <tr key={e.id} className="hover:bg-zinc-50/70">
                      <td className="px-4 py-3 text-xs text-zinc-500">
                        {new Date(e.createdAt).toLocaleDateString("en-IN")}
                      </td>
                      <td className="px-4 py-3 font-medium text-zinc-900">{e.resident.fullName}</td>
                      <td className="px-4 py-3 text-xs font-mono text-zinc-600">{e.entryType}</td>
                      <td className="px-4 py-3 text-zinc-700">{e.description}</td>
                      <td
                        className={`px-4 py-3 text-right font-semibold ${
                          e.direction === "CREDIT" ? "text-emerald-700" : "text-rose-700"
                        }`}
                      >
                        {e.direction === "CREDIT" ? "+" : "-"}
                        {formatINR(e.amountPaise)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "checkout" && (
            <form
              noValidate
              onSubmit={handleCheckout}
              className="bg-white rounded-xl border border-zinc-200/80 p-6 max-w-xl shadow-xs space-y-4"
            >
              <div className="flex items-center gap-2 text-zinc-950 font-semibold">
                <LogOut className="w-5 h-5 text-zinc-700" />
                <h2>Checkout & Security Deposit Settlement</h2>
              </div>
              <p className="text-xs text-zinc-500">
                Itemizes deductions against the held security deposit, prevents over-refunds or duplicate
                settlements, closes the stay, and releases the bed to Cleaning.
              </p>
              <FormField label="Select Active Resident Stay" required error={checkoutErrors.stayId}>
                <select
                  value={checkoutStayId}
                  onChange={(e) => setCheckoutStayId(e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(
                    checkoutErrors.stayId
                  )}`}
                >
                  <option value="">Choose resident...</option>
                  {residents.map(
                    (r) =>
                      r.stays[0] && (
                        <option key={r.stays[0].id} value={r.stays[0].id}>
                          {r.fullName} — Bed {r.stays[0].bed.bedCode}
                        </option>
                      )
                  )}
                </select>
              </FormField>
              <div className="grid grid-cols-2 gap-3 items-start">
                <FormField label="Deduction Reason" required error={checkoutErrors.deductionReason}>
                  <input
                    value={deductionReason}
                    onChange={(e) => setDeductionReason(e.target.value)}
                    className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(
                      checkoutErrors.deductionReason
                    )}`}
                  />
                </FormField>
                <FormField label="Deduction Amount (₹)" required error={checkoutErrors.deductionRupees}>
                  <input
                    type="number"
                    value={deductionRupees}
                    onChange={(e) => setDeductionRupees(Number(e.target.value))}
                    className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(
                      checkoutErrors.deductionRupees
                    )}`}
                  />
                </FormField>
              </div>
              <label className="flex items-center gap-2 text-xs text-zinc-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={waiveNoticePeriod}
                  onChange={(e) => setWaiveNoticePeriod(e.target.checked)}
                  className="rounded border-zinc-300"
                />
                Waive notice period requirement (requires Owner/Admin/Accountant authorization)
              </label>
              <LoadingButton
                type="submit"
                loading={submitting}
                loadingText="Settling..."
                className="w-full py-2.5 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg"
              >
                Approve & Settle Checkout
              </LoadingButton>
            </form>
          )}

          {tab === "expenses" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form
                noValidate
                onSubmit={handleCreateExpense}
                className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs space-y-3 h-fit"
              >
                <h3 className="font-semibold text-sm text-zinc-950 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-zinc-600" /> Record Property Expense
                </h3>
                <FormField label="Property" required error={expenseErrors.propertyId}>
                  <select
                    value={expPropId}
                    onChange={(e) => setExpPropId(e.target.value)}
                    className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(
                      expenseErrors.propertyId
                    )}`}
                  >
                    {properties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField label="Category" required error={expenseErrors.category}>
                  <input
                    placeholder="e.g. Electricity, Plumbing"
                    value={expCategory}
                    onChange={(e) => setExpCategory(e.target.value)}
                    className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(
                      expenseErrors.category
                    )}`}
                  />
                </FormField>
                <FormField label="Vendor Name" required error={expenseErrors.vendor}>
                  <input
                    placeholder="Vendor Name"
                    value={expVendor}
                    onChange={(e) => setExpVendor(e.target.value)}
                    className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(
                      expenseErrors.vendor
                    )}`}
                  />
                </FormField>
                <FormField label="Amount (₹)" required error={expenseErrors.amountRupees}>
                  <input
                    type="number"
                    placeholder="Amount (₹)"
                    value={expAmount || ""}
                    onChange={(e) => setExpAmount(Number(e.target.value))}
                    className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(
                      expenseErrors.amountRupees
                    )}`}
                  />
                </FormField>
                <FormField label="Description" required error={expenseErrors.description}>
                  <input
                    placeholder="Description"
                    value={expDesc}
                    onChange={(e) => setExpDesc(e.target.value)}
                    className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(
                      expenseErrors.description
                    )}`}
                  />
                </FormField>
                <LoadingButton
                  type="submit"
                  loading={submitting}
                  loadingText="Saving..."
                  className="w-full py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg"
                >
                  Save Expense
                </LoadingButton>
              </form>

              <div className="lg:col-span-2 bg-white rounded-xl border border-zinc-200/80 overflow-hidden shadow-xs">
                <table className="w-full text-sm text-left">
                  <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider border-b border-zinc-200/80">
                    <tr>
                      <th className="px-4 py-3">Property</th>
                      <th className="px-4 py-3">Category / Vendor</th>
                      <th className="px-4 py-3">Description</th>
                      <th className="px-4 py-3 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {expenses.map((ex) => (
                      <tr key={ex.id}>
                        <td className="px-4 py-3 text-zinc-700">{ex.property.name}</td>
                        <td className="px-4 py-3">
                          <p className="font-medium text-zinc-900">{ex.category}</p>
                          <p className="text-xs text-zinc-500">{ex.vendor}</p>
                        </td>
                        <td className="px-4 py-3 text-zinc-600">{ex.description}</td>
                        <td className="px-4 py-3 text-right font-semibold text-rose-700">
                          {formatINR(ex.amountPaise)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}

      <Modal
        open={Boolean(discountTarget)}
        onClose={() => setDiscountTarget(null)}
        title={`Apply Concession — ${discountTarget?.resident.fullName}`}
        description={`Remaining balance: ${
          discountTarget ? formatINR(discountTarget.amountPaise - discountTarget.paidPaise) : ""
        }`}
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleApplyDiscount} className="space-y-4">
          <FormField label="Discount Amount (₹)" required>
            <input
              type="number"
              min={1}
              required
              value={discountRupees || ""}
              onChange={(e) => setDiscountRupees(Number(e.target.value))}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            />
          </FormField>
          <FormField label="Concession Reason" required>
            <input
              required
              value={discountReason}
              onChange={(e) => setDiscountReason(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setDiscountTarget(null)}
              className="px-4 py-2 text-sm text-zinc-600 hover:text-zinc-900"
            >
              Cancel
            </button>
            <LoadingButton
              type="submit"
              loading={submitting}
              loadingText="Applying..."
              className="px-4 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg"
            >
              Apply Discount
            </LoadingButton>
          </div>
        </form>
      </Modal>
    </>
  );
}
