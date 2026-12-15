"use client";

import React, { useEffect, useState } from "react";
import { formatINR } from "@/lib/currency";
import { KpiSkeletonGrid, TableSkeleton } from "@/components/Skeleton";
import { LoadingButton } from "@/components/LoadingButton";
import { HeartHandshake, CheckCircle2 } from "lucide-react";

interface GuardianChildLink {
  id: string;
  relationship: string;
  resident: {
    id: string;
    fullName: string;
    status: string;
    property: { name: string };
    stays: { bed: { bedCode: string } }[];
    invoices: { id: string; billingPeriod: string; amountPaise: number; paidPaise: number; status: string }[];
    leavePasses: {
      id: string;
      passCode: string;
      destination: string;
      reason: string;
      status: string;
      requiresGuardian: boolean;
      guardianApproved: boolean;
    }[];
    attendanceRecords: { id: string; sessionDate: string; sessionType: string; status: string }[];
  };
}

export default function GuardianPortalPage() {
  const [links, setLinks] = useState<GuardianChildLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState("");

  async function loadGuardian() {
    try {
      const res = await fetch("/api/guardian");
      if (res.ok) setLinks((await res.json()).links);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadGuardian();
  }, []);

  async function handleApprove(passId: string, action: "APPROVE" | "REJECT") {
    setBusyId(`${passId}:${action}`);
    setMsg("");
    try {
      const res = await fetch(`/api/leave-passes/${passId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      if (res.ok) {
        setMsg(`Leave pass ${action.toLowerCase()}d.`);
        await loadGuardian();
      }
    } finally {
      setBusyId(null);
    }
  }

  if (loading) {
    return (
      <>
        <KpiSkeletonGrid count={2} />
        <TableSkeleton rows={4} cols={3} />
      </>
    );
  }

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950 flex items-center gap-2">
          <HeartHandshake className="w-6 h-6 text-zinc-700" /> Parent & Guardian Portal
        </h1>
        <p className="text-sm text-zinc-500">
          Verified guardian view for linked students, leave approvals, attendance, and fee status.
        </p>
      </div>

      {msg && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {msg}
        </div>
      )}

      {links.length === 0 ? (
        <div className="bg-white p-8 rounded-xl border border-zinc-200 text-center text-sm text-zinc-500">
          No active linked residents found. Contact your hostel administrator.
        </div>
      ) : (
        <div className="space-y-6">
          {links.map(({ resident, relationship }) => (
            <div key={resident.id} className="bg-white p-6 rounded-xl border border-zinc-200/80 shadow-xs space-y-5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between border-b border-zinc-100 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold text-zinc-950">{resident.fullName}</h2>
                    {resident.status === "NOTICE" && (
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800">
                        ON NOTICE
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-500">
                    {relationship} • {resident.property.name}{" "}
                    {resident.stays[0] ? `• Bed ${resident.stays[0].bed.bedCode}` : ""}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-2.5">
                    Leave Requests & Gate Passes
                  </h3>
                  <div className="space-y-2">
                    {resident.leavePasses.map((p) => (
                      <div key={p.id} className="p-3 rounded-lg bg-zinc-50 border border-zinc-100 flex items-center justify-between gap-3">
                        <div>
                          <p className="text-sm font-medium text-zinc-900">
                            {p.destination} <span className="font-mono text-xs text-zinc-500">({p.passCode})</span>
                          </p>
                          <p className="text-xs text-zinc-500">{p.reason} • {p.status}</p>
                        </div>
                        {p.status === "PENDING_GUARDIAN" && (
                          <div className="flex gap-1.5">
                            <LoadingButton
                              loading={busyId === `${p.id}:APPROVE`}
                              onClick={() => handleApprove(p.id, "APPROVE")}
                              className="text-xs px-2.5 py-1 rounded bg-emerald-600 text-white"
                            >
                              Approve
                            </LoadingButton>
                            <LoadingButton
                              loading={busyId === `${p.id}:REJECT`}
                              onClick={() => handleApprove(p.id, "REJECT")}
                              className="text-xs px-2.5 py-1 rounded border border-rose-200 text-rose-700"
                            >
                              Reject
                            </LoadingButton>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500 mb-2.5">
                    Recent Invoices & Attendance
                  </h3>
                  <div className="space-y-2">
                    {resident.invoices.map((inv) => (
                      <div key={inv.id} className="p-2.5 rounded-lg bg-zinc-50 border border-zinc-100 flex justify-between text-xs">
                        <span>{inv.billingPeriod} Rent</span>
                        <span className="font-medium">
                          {formatINR(inv.paidPaise)} / {formatINR(inv.amountPaise)} ({inv.status})
                        </span>
                      </div>
                    ))}
                    {resident.attendanceRecords.slice(0, 4).map((a) => (
                      <div key={a.id} className="p-2 rounded-lg border border-zinc-100 flex justify-between text-xs text-zinc-600">
                        <span>{a.sessionDate} ({a.sessionType})</span>
                        <span className="font-semibold">{a.status}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}
