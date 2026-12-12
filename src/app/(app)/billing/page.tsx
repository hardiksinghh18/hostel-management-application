"use client";

import React, { useEffect, useState, useCallback } from "react";
import { formatINR, rupeesToPaise } from "@/lib/currency";
import { TableSkeleton } from "@/components/Skeleton";
import { ReceiptIndianRupee, CalendarPlus, CheckCircle2, LogOut, Wallet } from "lucide-react";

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

export default function BillingPage() {
  const [tab, setTab] = useState<"invoices" | "ledger" | "checkout" | "expenses">("invoices");
  const [invoices, setInvoices] = useState<InvoiceItem[]>([]);
  const [ledger, setLedger] = useState<LedgerItem[]>([]);
  const [residents, setResidents] = useState<ActiveResident[]>([]);
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [properties, setProperties] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [billingPeriod, setBillingPeriod] = useState("2026-12");

  const [payTarget, setPayTarget] = useState<InvoiceItem | null>(null);
  const [payAmountRupees, setPayAmountRupees] = useState(0);
  const [payMethod, setPayMethod] = useState<"UPI" | "CASH" | "BANK_TRANSFER" | "CARD">("UPI");
  const [payRef, setPayRef] = useState("");

  const [checkoutStayId, setCheckoutStayId] = useState("");
  const [deductionReason, setDeductionReason] = useState("Room cleaning & minor repair");
  const [deductionRupees, setDeductionRupees] = useState(0);

  const [expPropId, setExpPropId] = useState("");
  const [expCategory, setExpCategory] = useState("Utilities");
  const [expVendor, setExpVendor] = useState("");
  const [expAmount, setExpAmount] = useState(0);
  const [expDesc, setExpDesc] = useState("");

  const loadAll = useCallback(async () => {
    try {
      const [invRes, ledRes, resRes, expRes, propRes] = await Promise.all([
        fetch("/api/invoices"),
        fetch("/api/ledger"),
        fetch("/api/residents?status=ACTIVE"),
        fetch("/api/expenses"),
        fetch("/api/properties"),
      ]);

      if (invRes.ok) setInvoices((await invRes.json()).invoices);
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
  }

  async function handleRecordPayment(e: React.FormEvent) {
    e.preventDefault();
    if (!payTarget) return;
    setError("");
    const res = await fetch("/api/payments", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        residentId: payTarget.resident.id,
        invoiceId: payTarget.id,
        amountPaise: rupeesToPaise(Number(payAmountRupees)),
        method: payMethod,
        referenceNo: payRef || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Payment recording failed");
      return;
    }
    setPayTarget(null);
    setPayRef("");
    setSuccessMsg("Payment recorded and ledger updated.");
    await loadAll();
  }

  async function handleCheckout(e: React.FormEvent) {
    e.preventDefault();
    if (!checkoutStayId) return;
    setError("");
    const deductions =
      Number(deductionRupees) > 0
        ? [{ reason: deductionReason, amountPaise: rupeesToPaise(Number(deductionRupees)) }]
        : [];

    const res = await fetch(`/api/stays/${checkoutStayId}/checkout`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deductions }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Checkout settlement failed");
      return;
    }
    setCheckoutStayId("");
    setDeductionRupees(0);
    setSuccessMsg(
      `Checkout settled! Held: ${formatINR(data.settlement.depositHeldPaise)}, Deductions: ${formatINR(
        data.settlement.deductionsPaise
      )}, Refunded: ${formatINR(data.settlement.refundedPaise)}. Bed released to Cleaning.`
    );
    await loadAll();
  }

  async function handleCreateExpense(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        propertyId: expPropId,
        category: expCategory,
        vendor: expVendor,
        amountPaise: rupeesToPaise(Number(expAmount)),
        description: expDesc,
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
          <button
            onClick={handleGenerateInvoices}
            className="px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg flex items-center gap-1.5 shadow-2xs"
          >
            <CalendarPlus className="w-4 h-4" />
            Run Billing Cycle
          </button>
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
          { id: "invoices", label: "Invoices & Payments" },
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

      {payTarget && (
        <form
          onSubmit={handleRecordPayment}
          className="mb-6 bg-zinc-100 border border-zinc-300 p-4 rounded-xl grid grid-cols-1 md:grid-cols-5 gap-3 items-end"
        >
          <div className="md:col-span-2">
            <p className="text-xs font-semibold text-zinc-950">
              Record Payment for {payTarget.resident.fullName} ({payTarget.billingPeriod})
            </p>
            <p className="text-xs text-zinc-600">
              Due: {formatINR(payTarget.amountPaise - payTarget.paidPaise)}
            </p>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-zinc-700 mb-1">Amount (₹)</label>
            <input
              type="number"
              min={1}
              required
              value={payAmountRupees}
              onChange={(e) => setPayAmountRupees(Number(e.target.value))}
              className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-lg text-sm text-zinc-900"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-zinc-700 mb-1">Method / Ref</label>
            <div className="flex gap-1.5">
              <select
                value={payMethod}
                onChange={(e) => setPayMethod(e.target.value as typeof payMethod)}
                className="px-2 py-2 bg-white border border-zinc-300 rounded-lg text-xs text-zinc-900"
              >
                <option value="UPI">UPI</option>
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank</option>
                <option value="CARD">Card</option>
              </select>
              <input
                placeholder="UTR / Ref"
                value={payRef}
                onChange={(e) => setPayRef(e.target.value)}
                className="w-full px-2 py-2 bg-white border border-zinc-300 rounded-lg text-xs text-zinc-900"
              />
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPayTarget(null)}
              className="px-3 py-2 text-xs text-zinc-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="flex-1 py-2 bg-zinc-950 text-white text-xs font-medium rounded-lg"
            >
              Save Payment
            </button>
          </div>
        </form>
      )}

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
                            <button
                              onClick={() => {
                                setPayTarget(inv);
                                setPayAmountRupees((inv.amountPaise - inv.paidPaise) / 100);
                              }}
                              className="inline-flex items-center gap-1 text-xs px-3 py-1.5 rounded-md bg-zinc-950 text-white hover:bg-zinc-800 font-medium"
                            >
                              <ReceiptIndianRupee className="w-3.5 h-3.5" /> Record Payment
                            </button>
                          )}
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
              <div>
                <label className="block text-xs font-medium text-zinc-700 mb-1">
                  Select Active Resident Stay
                </label>
                <select
                  required
                  value={checkoutStayId}
                  onChange={(e) => setCheckoutStayId(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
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
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Deduction Reason
                  </label>
                  <input
                    value={deductionReason}
                    onChange={(e) => setDeductionReason(e.target.value)}
                    className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 mb-1">
                    Deduction Amount (₹)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={deductionRupees}
                    onChange={(e) => setDeductionRupees(Number(e.target.value))}
                    className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
                  />
                </div>
              </div>
              <button
                type="submit"
                className="w-full py-2.5 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg"
              >
                Approve & Settle Checkout
              </button>
            </form>
          )}

          {tab === "expenses" && (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
              <form
                onSubmit={handleCreateExpense}
                className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs space-y-3 h-fit"
              >
                <h3 className="font-semibold text-sm text-zinc-950 flex items-center gap-2">
                  <Wallet className="w-4 h-4 text-zinc-600" /> Record Property Expense
                </h3>
                <select
                  required
                  value={expPropId}
                  onChange={(e) => setExpPropId(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
                >
                  {properties.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
                <input
                  required
                  placeholder="Category (e.g. Electricity, Plumbing)"
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
                />
                <input
                  required
                  placeholder="Vendor Name"
                  value={expVendor}
                  onChange={(e) => setExpVendor(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
                />
                <input
                  type="number"
                  min={1}
                  required
                  placeholder="Amount (₹)"
                  value={expAmount || ""}
                  onChange={(e) => setExpAmount(Number(e.target.value))}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
                />
                <input
                  required
                  placeholder="Description"
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
                />
                <button
                  type="submit"
                  className="w-full py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg"
                >
                  Save Expense
                </button>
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
    </>
  );
}
