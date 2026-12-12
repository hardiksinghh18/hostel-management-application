"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { formatINR } from "@/lib/currency";
import { BedDouble, ReceiptIndianRupee, Wrench, Megaphone, RotateCcw } from "lucide-react";

interface PortalData {
  resident: {
    id: string;
    fullName: string;
    phone: string;
    kycStatus: string;
    property: { name: string; address: string; city: string };
    stays: {
      id: string;
      monthlyRentPaise: number;
      depositPaise: number;
      checkInDate: string;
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
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Plumbing");
  const [description, setDescription] = useState("");
  const [msg, setMsg] = useState("");

  async function loadPortal() {
    const res = await fetch("/api/portal");
    if (res.ok) setData(await res.json());
  }

  useEffect(() => {
    loadPortal();
  }, []);

  async function submitTicket(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title, category, priority: "MEDIUM", description }),
    });
    if (res.ok) {
      setTitle("");
      setDescription("");
      setMsg("Complaint submitted successfully.");
      await loadPortal();
    }
  }

  async function reopenTicket(id: string) {
    const res = await fetch(`/api/tickets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: "REOPENED" }),
    });
    if (res.ok) await loadPortal();
  }

  if (!data) {
    return (
      <AppShell>
        <div className="text-sm text-slate-500">Loading your resident portal...</div>
      </AppShell>
    );
  }

  const { resident, announcements } = data;
  const activeStay = resident.stays[0];
  const pendingDues = resident.invoices.reduce(
    (sum, i) => (i.status !== "VOID" ? sum + (i.amountPaise - i.paidPaise) : sum),
    0
  );

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Welcome, {resident.fullName}</h1>
        <p className="text-sm text-slate-500">
          {resident.property.name} • {resident.property.address}, {resident.property.city}
        </p>
      </div>

      {/* Top Summary Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
            <BedDouble className="w-4 h-4 text-indigo-600" /> My Room & Bed
          </div>
          {activeStay ? (
            <>
              <p className="text-xl font-bold text-slate-900">
                Bed {activeStay.bed.bedCode} (Room {activeStay.bed.room.roomNumber})
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Rent: {formatINR(activeStay.monthlyRentPaise)}/mo • Deposit:{" "}
                {formatINR(activeStay.depositPaise)}
              </p>
            </>
          ) : (
            <p className="text-sm text-slate-500">No active bed assigned</p>
          )}
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
            <ReceiptIndianRupee className="w-4 h-4 text-amber-600" /> Pending Dues
          </div>
          <p className="text-xl font-bold text-amber-700">{formatINR(pendingDues)}</p>
          <p className="text-xs text-slate-500 mt-1">
            {resident.invoices.length} invoice(s) on record
          </p>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
            <Megaphone className="w-4 h-4 text-emerald-600" /> KYC & Notices
          </div>
          <p className="text-xl font-bold text-slate-900">KYC: {resident.kycStatus}</p>
          <p className="text-xs text-slate-500 mt-1">{announcements.length} active notice(s)</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Invoices & Ledger */}
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
          <h2 className="font-semibold text-slate-900 mb-3">My Invoices & Dues</h2>
          <div className="space-y-2.5">
            {resident.invoices.map((inv) => (
              <div
                key={inv.id}
                className="p-3 rounded-lg border border-slate-100 bg-slate-50 flex items-center justify-between"
              >
                <div>
                  <p className="text-sm font-medium text-slate-900">{inv.description}</p>
                  <p className="text-xs text-slate-500">
                    Paid {formatINR(inv.paidPaise)} of {formatINR(inv.amountPaise)}
                  </p>
                </div>
                <span
                  className={`text-xs font-semibold px-2 py-0.5 rounded ${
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

          <h3 className="font-semibold text-slate-900 mt-6 mb-2 text-sm">Recent Ledger</h3>
          <div className="space-y-1.5 text-xs">
            {resident.ledgerEntries.slice(0, 6).map((l) => (
              <div key={l.id} className="flex justify-between py-1 border-b border-slate-100">
                <span className="text-slate-600">{l.description}</span>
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

        {/* Submit & Track Complaints */}
        <div className="space-y-6">
          <form
            onSubmit={submitTicket}
            className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3"
          >
            <h2 className="font-semibold text-slate-900 flex items-center gap-2">
              <Wrench className="w-4 h-4 text-indigo-600" /> Report a Maintenance Issue
            </h2>
            {msg && <p className="text-xs text-emerald-700">{msg}</p>}
            <div className="grid grid-cols-2 gap-2">
              <input
                required
                placeholder="Issue Title"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
              />
              <input
                required
                placeholder="Category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
              />
            </div>
            <textarea
              required
              rows={2}
              placeholder="Describe the issue..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg"
            >
              Submit Complaint
            </button>
          </form>

          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
            <h2 className="font-semibold text-slate-900 mb-3">My Tickets</h2>
            <div className="space-y-2">
              {resident.tickets.map((t) => (
                <div
                  key={t.id}
                  className="p-3 rounded-lg border border-slate-100 bg-slate-50 flex items-center justify-between"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">{t.title}</p>
                    <p className="text-xs text-slate-500">{t.status}</p>
                  </div>
                  {t.status === "RESOLVED" && (
                    <button
                      onClick={() => reopenTicket(t.id)}
                      className="text-xs px-2.5 py-1 rounded border border-slate-300 hover:bg-white flex items-center gap-1 text-slate-700"
                    >
                      <RotateCcw className="w-3 h-3" /> Reopen
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </AppShell>
  );
}
