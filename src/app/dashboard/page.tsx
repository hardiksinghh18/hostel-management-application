"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { AppShell } from "@/components/AppShell";
import { formatINR } from "@/lib/currency";
import {
  BedDouble,
  IndianRupee,
  AlertCircle,
  Wrench,
  Megaphone,
  ArrowRight,
  Download,
} from "lucide-react";

interface Kpis {
  physicalBeds: number;
  sellableBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  occupancyRate: number;
  activeResidentsCount: number;
  totalBilledPaise: number;
  totalCollectedPaise: number;
  outstandingPaise: number;
  overdueInvoicesCount: number;
  totalExpensesPaise: number;
  openTicketsCount: number;
}

interface AnnouncementItem {
  id: string;
  title: string;
  body: string;
  createdAt: string;
}

export default function DashboardPage() {
  const [kpis, setKpis] = useState<Kpis | null>(null);
  const [announcements, setAnnouncements] = useState<AnnouncementItem[]>([]);
  const [showNoticeForm, setShowNoticeForm] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState("");
  const [noticeBody, setNoticeBody] = useState("");

  async function loadDashboard() {
    const res = await fetch("/api/dashboard");
    if (res.ok) {
      const data = await res.json();
      setKpis(data.kpis);
      setAnnouncements(data.announcements);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  async function handlePostAnnouncement(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch("/api/announcements", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title: noticeTitle, body: noticeBody }),
    });
    if (res.ok) {
      setShowNoticeForm(false);
      setNoticeTitle("");
      setNoticeBody("");
      await loadDashboard();
    }
  }

  function exportSummaryCsv() {
    if (!kpis) return;
    const rows = [
      ["Metric", "Value"],
      ["Physical Beds", String(kpis.physicalBeds)],
      ["Sellable Beds", String(kpis.sellableBeds)],
      ["Occupied Beds", String(kpis.occupiedBeds)],
      ["Vacant Beds", String(kpis.vacantBeds)],
      ["Occupancy Rate (%)", String(kpis.occupancyRate)],
      ["Total Billed (INR)", String(kpis.totalBilledPaise / 100)],
      ["Total Collected (INR)", String(kpis.totalCollectedPaise / 100)],
      ["Outstanding Dues (INR)", String(kpis.outstandingPaise / 100)],
      ["Total Expenses (INR)", String(kpis.totalExpensesPaise / 100)],
      ["Open Tickets", String(kpis.openTicketsCount)],
    ];
    const csv = rows.map((r) => r.join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `hostelops-summary-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <AppShell>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Command Center</h1>
          <p className="text-sm text-slate-500">
            Reconciled live occupancy, collections, overdue dues, and operational exceptions.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={exportSummaryCsv}
            className="px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-sm font-medium rounded-lg flex items-center gap-1.5"
          >
            <Download className="w-4 h-4" /> Export CSV
          </button>
          <button
            onClick={() => setShowNoticeForm(!showNoticeForm)}
            className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg flex items-center gap-1.5"
          >
            <Megaphone className="w-4 h-4" /> Post Notice
          </button>
        </div>
      </div>

      {showNoticeForm && (
        <form
          onSubmit={handlePostAnnouncement}
          className="mb-6 bg-white p-5 rounded-xl border border-slate-200 shadow-sm space-y-3"
        >
          <input
            required
            placeholder="Announcement Title (e.g. Water Tank Cleaning on Sunday)"
            value={noticeTitle}
            onChange={(e) => setNoticeTitle(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
          />
          <textarea
            required
            rows={2}
            placeholder="Message to residents & staff..."
            value={noticeBody}
            onChange={(e) => setNoticeBody(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg"
          >
            Publish Announcement
          </button>
        </form>
      )}

      {!kpis ? (
        <div className="text-sm text-slate-500">Loading command center metrics...</div>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs mb-2">
                <span>Sellable Occupancy</span>
                <BedDouble className="w-4 h-4 text-indigo-600" />
              </div>
              <p className="text-2xl font-bold text-slate-900">{kpis.occupancyRate}%</p>
              <p className="text-xs text-slate-500 mt-1">
                {kpis.occupiedBeds} occupied / {kpis.sellableBeds} sellable ({kpis.vacantBeds} vacant)
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs mb-2">
                <span>Rent Collected</span>
                <IndianRupee className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold text-emerald-700">
                {formatINR(kpis.totalCollectedPaise)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                Out of {formatINR(kpis.totalBilledPaise)} billed
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs mb-2">
                <span>Outstanding Dues</span>
                <AlertCircle className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-bold text-amber-700">
                {formatINR(kpis.outstandingPaise)}
              </p>
              <p className="text-xs text-slate-500 mt-1">
                {kpis.overdueInvoicesCount} pending/partial invoice(s)
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <div className="flex items-center justify-between text-slate-500 text-xs mb-2">
                <span>Open Maintenance</span>
                <Wrench className="w-4 h-4 text-rose-600" />
              </div>
              <p className="text-2xl font-bold text-slate-900">{kpis.openTicketsCount}</p>
              <p className="text-xs text-slate-500 mt-1">
                Expenses recorded: {formatINR(kpis.totalExpensesPaise)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <h2 className="font-semibold text-slate-900 mb-3">Quick Operational Actions</h2>
              <div className="space-y-2">
                <Link
                  href="/properties"
                  className="flex items-center justify-between p-3 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition"
                >
                  <span className="text-sm font-medium text-slate-800">
                    Inspect Occupancy Board ({kpis.vacantBeds} beds available)
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </Link>
                <Link
                  href="/billing"
                  className="flex items-center justify-between p-3 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition"
                >
                  <span className="text-sm font-medium text-slate-800">
                    Collect Dues & Run Monthly Billing ({kpis.overdueInvoicesCount} open)
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </Link>
                <Link
                  href="/maintenance"
                  className="flex items-center justify-between p-3 rounded-lg border border-slate-200 hover:border-indigo-300 hover:bg-indigo-50/40 transition"
                >
                  <span className="text-sm font-medium text-slate-800">
                    Triage Maintenance Tickets ({kpis.openTicketsCount} open)
                  </span>
                  <ArrowRight className="w-4 h-4 text-slate-400" />
                </Link>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm">
              <h2 className="font-semibold text-slate-900 mb-3">Recent Announcements</h2>
              {announcements.length === 0 ? (
                <p className="text-sm text-slate-500">No announcements posted yet.</p>
              ) : (
                <div className="space-y-3">
                  {announcements.map((a) => (
                    <div key={a.id} className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                      <p className="text-sm font-semibold text-slate-900">{a.title}</p>
                      <p className="text-xs text-slate-600 mt-1">{a.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </AppShell>
  );
}
