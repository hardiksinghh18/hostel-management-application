"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { formatINR } from "@/lib/currency";
import { KpiSkeletonGrid, Skeleton } from "@/components/Skeleton";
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
  const [loading, setLoading] = useState(true);
  const [showNoticeForm, setShowNoticeForm] = useState(false);
  const [noticeTitle, setNoticeTitle] = useState("");
  const [noticeBody, setNoticeBody] = useState("");

  async function loadDashboard() {
    setLoading(true);
    try {
      const res = await fetch("/api/dashboard");
      if (res.ok) {
        const data = await res.json();
        setKpis(data.kpis);
        setAnnouncements(data.announcements);
      }
    } finally {
      setLoading(false);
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
    <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">Command Center</h1>
          <p className="text-sm text-zinc-500">
            Reconciled live occupancy, collections, overdue dues, and operational exceptions.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={exportSummaryCsv}
            disabled={!kpis}
            className="px-3.5 py-2 bg-white border border-zinc-200 hover:bg-zinc-50 disabled:opacity-50 text-zinc-800 text-sm font-medium rounded-lg flex items-center gap-1.5 shadow-2xs transition"
          >
            <Download className="w-4 h-4 text-zinc-500" /> Export CSV
          </button>
          <button
            onClick={() => setShowNoticeForm(!showNoticeForm)}
            className="px-3.5 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg flex items-center gap-1.5 shadow-2xs transition"
          >
            <Megaphone className="w-4 h-4" /> Post Notice
          </button>
        </div>
      </div>

      {showNoticeForm && (
        <form
          onSubmit={handlePostAnnouncement}
          className="mb-6 bg-white p-5 rounded-xl border border-zinc-200 shadow-xs space-y-3"
        >
          <input
            required
            placeholder="Announcement Title (e.g. Water Tank Cleaning on Sunday)"
            value={noticeTitle}
            onChange={(e) => setNoticeTitle(e.target.value)}
            className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900 focus:outline-none focus:border-zinc-900"
          />
          <textarea
            required
            rows={2}
            placeholder="Message to residents & staff..."
            value={noticeBody}
            onChange={(e) => setNoticeBody(e.target.value)}
            className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900 focus:outline-none focus:border-zinc-900"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg"
          >
            Publish Announcement
          </button>
        </form>
      )}

      {loading || !kpis ? (
        <>
          <KpiSkeletonGrid count={4} />
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white p-5 rounded-xl border border-zinc-200/80 space-y-3">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
              <Skeleton className="h-11 w-full" />
            </div>
            <div className="bg-white p-5 rounded-xl border border-zinc-200/80 space-y-3">
              <Skeleton className="h-5 w-44" />
              <Skeleton className="h-16 w-full" />
              <Skeleton className="h-16 w-full" />
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
            <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
              <div className="flex items-center justify-between text-zinc-500 text-xs font-medium mb-2">
                <span>Sellable Occupancy</span>
                <BedDouble className="w-4 h-4 text-zinc-400" />
              </div>
              <p className="text-2xl font-semibold text-zinc-950 tracking-tight">
                {kpis.occupancyRate}%
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                {kpis.occupiedBeds} occupied / {kpis.sellableBeds} sellable ({kpis.vacantBeds} vacant)
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
              <div className="flex items-center justify-between text-zinc-500 text-xs font-medium mb-2">
                <span>Rent Collected</span>
                <IndianRupee className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-semibold text-emerald-700 tracking-tight">
                {formatINR(kpis.totalCollectedPaise)}
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Out of {formatINR(kpis.totalBilledPaise)} billed
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
              <div className="flex items-center justify-between text-zinc-500 text-xs font-medium mb-2">
                <span>Outstanding Dues</span>
                <AlertCircle className="w-4 h-4 text-amber-600" />
              </div>
              <p className="text-2xl font-semibold text-amber-700 tracking-tight">
                {formatINR(kpis.outstandingPaise)}
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                {kpis.overdueInvoicesCount} pending/partial invoice(s)
              </p>
            </div>

            <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
              <div className="flex items-center justify-between text-zinc-500 text-xs font-medium mb-2">
                <span>Open Maintenance</span>
                <Wrench className="w-4 h-4 text-rose-600" />
              </div>
              <p className="text-2xl font-semibold text-zinc-950 tracking-tight">
                {kpis.openTicketsCount}
              </p>
              <p className="text-xs text-zinc-500 mt-1">
                Expenses recorded: {formatINR(kpis.totalExpensesPaise)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
              <h2 className="font-semibold text-sm text-zinc-950 mb-3">Quick Operational Actions</h2>
              <div className="space-y-2">
                <Link
                  href="/properties"
                  className="flex items-center justify-between p-3 rounded-lg border border-zinc-200/80 hover:border-zinc-400 hover:bg-zinc-50/70 transition"
                >
                  <span className="text-sm font-medium text-zinc-800">
                    Inspect Occupancy Board ({kpis.vacantBeds} beds available)
                  </span>
                  <ArrowRight className="w-4 h-4 text-zinc-400" />
                </Link>
                <Link
                  href="/billing"
                  className="flex items-center justify-between p-3 rounded-lg border border-zinc-200/80 hover:border-zinc-400 hover:bg-zinc-50/70 transition"
                >
                  <span className="text-sm font-medium text-zinc-800">
                    Collect Dues & Run Monthly Billing ({kpis.overdueInvoicesCount} open)
                  </span>
                  <ArrowRight className="w-4 h-4 text-zinc-400" />
                </Link>
                <Link
                  href="/maintenance"
                  className="flex items-center justify-between p-3 rounded-lg border border-zinc-200/80 hover:border-zinc-400 hover:bg-zinc-50/70 transition"
                >
                  <span className="text-sm font-medium text-zinc-800">
                    Triage Maintenance Tickets ({kpis.openTicketsCount} open)
                  </span>
                  <ArrowRight className="w-4 h-4 text-zinc-400" />
                </Link>
              </div>
            </div>

            <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs">
              <h2 className="font-semibold text-sm text-zinc-950 mb-3">Recent Announcements</h2>
              {announcements.length === 0 ? (
                <p className="text-sm text-zinc-500">No announcements posted yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {announcements.map((a) => (
                    <div key={a.id} className="p-3.5 rounded-lg bg-zinc-50 border border-zinc-100">
                      <p className="text-sm font-medium text-zinc-900">{a.title}</p>
                      <p className="text-xs text-zinc-600 mt-1">{a.body}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </>
  );
}
