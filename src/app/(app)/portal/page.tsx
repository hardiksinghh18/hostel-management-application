"use client";

import React, { useEffect, useState } from "react";
import { formatINR } from "@/lib/currency";
import { KpiSkeletonGrid, TableSkeleton } from "@/components/Skeleton";
import { FormField, inputTone } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { ticketFormSchema, validateWithZod, type FieldErrors } from "@/lib/validations";
import { BedDouble, ReceiptIndianRupee, Wrench, Megaphone, RotateCcw } from "lucide-react";

interface PortalData {
  resident: {
    id: string;
    fullName: string;
    phone: string;
    kycStatus: string;
    status: string;
    property: { name: string; address: string; city: string };
    stays: {
      id: string;
      monthlyRentPaise: number;
      depositPaise: number;
      checkInDate: string;
      noticeDate?: string | null;
      bed: { bedCode: string; room: { roomNumber: string; floor: number; roomType: string } };
    }[];
    invoices: {
      id: string;
      billingPeriod: string;
      amountPaise: number;
      paidPaise: number;
      status: string;
      description: string;
    }[];
    ledgerEntries: {
      id: string;
      entryType: string;
      direction: "DEBIT" | "CREDIT";
      amountPaise: number;
      description: string;
      createdAt: string;
    }[];
    tickets: {
      id: string;
      title: string;
      category: string;
      priority: string;
      status: string;
      description: string;
    }[];
  };
  announcements: { id: string; title: string; body: string; createdAt: string }[];
}

export default function ResidentPortalPage() {
  const [data, setData] = useState<PortalData | null>(null);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Plumbing");
  const [description, setDescription] = useState("");
  const [msg, setMsg] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [busyTicketId, setBusyTicketId] = useState<string | null>(null);

  async function loadPortal() {
    try {
      const res = await fetch("/api/portal");
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadPortal();
  }, []);

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    setMsg("");
    const parsed = validateWithZod(ticketFormSchema, {
      title,
      category,
      priority: "MEDIUM",
      description,
    });
    if (!parsed.success) {
      setFieldErrors(parsed.fieldErrors);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/tickets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      if (res.ok) {
        setTitle("");
        setDescription("");
        setMsg("Complaint submitted successfully.");
        await loadPortal();
      }
    } finally {
      setSubmitting(false);
    }
  }

  async function reopenTicket(id: string) {
    setBusyTicketId(id);
    try {
      const res = await fetch(`/api/tickets/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "REOPENED" }),
      });
      if (res.ok) await loadPortal();
    } finally {
      setBusyTicketId(null);
    }
  }

  if (loading || !data) {
    return (
      <>
        <div className="mb-6 space-y-2">
          <div className="h-7 w-56 animate-pulse rounded-lg bg-zinc-200/70" />
          <div className="h-4 w-72 animate-pulse rounded-lg bg-zinc-200/70" />
        </div>
        <KpiSkeletonGrid count={3} />
        <TableSkeleton rows={4} cols={3} />
      </>
    );
  }

  const { resident, announcements } = data;
  const activeStay = resident.stays[0];
  const pendingDues = resident.invoices.reduce(
    (sum, i) => (i.status !== "VOID" ? sum + (i.amountPaise - i.paidPaise) : sum),
    0
  );

  return (
    <>
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Welcome, {resident.fullName}
          </h1>
          <p className="text-sm text-zinc-500">
            {resident.property.name} • {resident.property.address}, {resident.property.city}
          </p>
        </div>
        {resident.status === "NOTICE" && (
          <span className="text-xs font-semibold px-3 py-1.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
            Notice Period Active
            {activeStay?.noticeDate
              ? ` (Started ${new Date(activeStay.noticeDate).toLocaleDateString("en-IN")})`
              : ""}
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
          <div className="flex items-center gap-2 text-xs text-zinc-500 font-medium mb-1">
            <BedDouble className="w-4 h-4 text-zinc-400" /> My Room & Bed
          </div>
          {activeStay ? (
            <>
              <p className="text-xl font-semibold text-zinc-950">
                Bed {activeStay.bed.bedCode} (Room {activeStay.bed.room.roomNumber})
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Rent: {formatINR(activeStay.monthlyRentPaise)}/mo • Deposit:{" "}
                {formatINR(activeStay.depositPaise)}
              </p>
            </>
          ) : (
            <p className="text-sm text-zinc-500">No active bed assigned</p>
          )}
        </div>

        <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
          <div className="flex items-center gap-2 text-xs text-zinc-500 font-medium mb-1">
            <ReceiptIndianRupee className="w-4 h-4 text-amber-600" /> Pending Dues
          </div>
          <p className="text-xl font-semibold text-amber-700">{formatINR(pendingDues)}</p>
          <p className="text-xs text-zinc-500 mt-1">
            {resident.invoices.length} invoice(s) on record
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
          <div className="flex items-center gap-2 text-xs text-zinc-500 font-medium mb-1">
            <Megaphone className="w-4 h-4 text-emerald-600" /> KYC & Notices
          </div>
          <p className="text-xl font-semibold text-zinc-950">KYC: {resident.kycStatus}</p>
          <p className="text-xs text-zinc-500 mt-1">{announcements.length} active notice(s)</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
          <h2 className="font-semibold text-sm text-zinc-950 mb-3">My Invoices & Dues</h2>
          <div className="space-y-2.5">
            {resident.invoices.map((inv) => (
              <div
                key={inv.id}
                className="p-3 rounded-lg border border-zinc-100 bg-zinc-50 flex items-center justify-between"
              >
                <div>
                  <p className="text-sm font-medium text-zinc-900">{inv.description}</p>
                  <p className="text-xs text-zinc-500">
                    Paid {formatINR(inv.paidPaise)} of {formatINR(inv.amountPaise)}
                  </p>
                </div>
                <span
                  className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                    inv.status === "PAID"
                      ? "bg-emerald-100 text-emerald-800"
                      : "bg-amber-100 text-amber-800"
                  }`}
                >
                  {inv.status}
                </span>
              </div>
            ))}
          </div>

          <h3 className="font-semibold text-zinc-950 mt-6 mb-2 text-sm">Recent Ledger</h3>
          <div className="space-y-1.5 text-xs">
            {resident.ledgerEntries.slice(0, 6).map((l) => (
              <div key={l.id} className="flex justify-between py-1.5 border-b border-zinc-100">
                <span className="text-zinc-600">{l.description}</span>
                <span
                  className={`font-semibold ${
                    l.direction === "CREDIT" ? "text-emerald-700" : "text-rose-700"
                  }`}
                >
                  {l.direction === "CREDIT" ? "+" : "-"}
                  {formatINR(l.amountPaise)}
                </span>
              </div>
            ))}
          </div>
        </div>

        <div className="space-y-6">
          <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
            <h2 className="font-semibold text-sm text-zinc-950 mb-3 flex items-center gap-2">
              <Megaphone className="w-4 h-4 text-emerald-600" /> Notices & Announcements
            </h2>
            {announcements.length === 0 ? (
              <p className="text-sm text-zinc-500">No announcements posted yet.</p>
            ) : (
              <div className="space-y-2.5">
                {announcements.map((a) => (
                  <div
                    key={a.id}
                    className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-100"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium text-zinc-900">{a.title}</p>
                      <span className="text-[11px] text-zinc-400 shrink-0">
                        {new Date(a.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-600 mt-1 whitespace-pre-wrap">{a.body}</p>
                  </div>
                ))}
              </div>
            )}
          </div>

          <form
            noValidate
            onSubmit={submitTicket}
            className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs space-y-3"
          >
            <h2 className="font-semibold text-sm text-zinc-950 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-zinc-500" /> Report a Maintenance Issue
            </h2>
            {msg && <p className="text-xs text-emerald-700">{msg}</p>}
            <div className="grid grid-cols-2 gap-2 items-start">
              <FormField label="Issue Title" required error={fieldErrors.title}>
                <input
                  placeholder="e.g. Fan noise"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(fieldErrors.title)}`}
                />
              </FormField>
              <FormField label="Category" required error={fieldErrors.category}>
                <input
                  placeholder="Category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(fieldErrors.category)}`}
                />
              </FormField>
            </div>
            <FormField label="Description" required error={fieldErrors.description}>
              <textarea
                rows={2}
                placeholder="Describe the issue..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(fieldErrors.description)}`}
              />
            </FormField>
            <LoadingButton
              type="submit"
              loading={submitting}
              loadingText="Submitting..."
              className="px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg"
            >
              Submit Complaint
            </LoadingButton>
          </form>

          <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
            <h2 className="font-semibold text-sm text-zinc-950 mb-3">My Tickets</h2>
            <div className="space-y-2">
              {resident.tickets.map((t) => (
                <div
                  key={t.id}
                  className="p-3 rounded-lg border border-zinc-100 bg-zinc-50 flex items-center justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-zinc-900">{t.title}</p>
                    <p className="text-xs text-zinc-500">{t.status}</p>
                  </div>
                  {t.status === "RESOLVED" && (
                    <LoadingButton
                      loading={busyTicketId === t.id}
                      onClick={() => reopenTicket(t.id)}
                      className="text-xs px-2.5 py-1 rounded-md border border-zinc-300 hover:bg-white text-zinc-700"
                    >
                      <RotateCcw className="w-3 h-3" /> Reopen
                    </LoadingButton>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
