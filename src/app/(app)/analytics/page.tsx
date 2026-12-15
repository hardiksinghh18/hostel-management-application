"use client";

import React, { useEffect, useState, useCallback } from "react";
import { formatINR, rupeesToPaise } from "@/lib/currency";
import { KpiSkeletonGrid, TableSkeleton } from "@/components/Skeleton";
import { FormField } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { useCurrentUser } from "@/components/AppShell";
import { BarChart3, AlertTriangle, FileSpreadsheet, Sliders, Download, CheckCircle2 } from "lucide-react";

interface Benchmark {
  propertyId: string;
  name: string;
  city: string;
  physicalBeds: number;
  sellableBeds: number;
  occupiedBeds: number;
  vacantBeds: number;
  occupancyRate: number;
  collectionRate: number;
  revenuePerSellableBedPaise: number;
  totalCollectedPaise: number;
  totalExpensesPaise: number;
  openTicketsCount: number;
}

export default function AnalyticsPage() {
  const currentUser = useCurrentUser();
  const role = currentUser?.role ?? "";
  const canManagePolicies = role === "OWNER" || role === "ADMIN";

  const allowedDatasets = [
    { value: "INVOICES" as const, label: "Invoices", roles: ["OWNER", "ADMIN", "ACCOUNTANT"] },
    { value: "PAYMENTS" as const, label: "Payments", roles: ["OWNER", "ADMIN", "ACCOUNTANT"] },
    { value: "EXPENSES" as const, label: "Expenses", roles: ["OWNER", "ADMIN", "ACCOUNTANT"] },
    { value: "RESIDENTS" as const, label: "Residents", roles: ["OWNER", "ADMIN", "WARDEN"] },
    { value: "ATTENDANCE" as const, label: "Attendance", roles: ["OWNER", "ADMIN", "WARDEN"] },
    { value: "LEAVE_PASSES" as const, label: "Leave Passes", roles: ["OWNER", "ADMIN", "WARDEN", "SECURITY"] },
  ].filter((d) => d.roles.includes(role));

  const [tab, setTab] = useState<"benchmarks" | "exceptions" | "reports" | "policies">("benchmarks");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [benchmarks, setBenchmarks] = useState<Benchmark[]>([]);
  const [forecast, setForecast] = useState({
    vacantNow: 0,
    expectedDeparturesNext30Days: 0,
    pendingAdmissionOffers: 0,
    projectedNetAvailable30Days: 0,
  });
  const [exceptions, setExceptions] = useState<{ id: string; rule: string; severity: string; message: string }[]>([]);

  // Report Builder
  const [dataset, setDataset] = useState<"RESIDENTS" | "INVOICES" | "PAYMENTS" | "EXPENSES" | "ATTENDANCE" | "LEAVE_PASSES">(
    allowedDatasets[0]?.value ?? "INVOICES"
  );
  const [reportCols, setReportCols] = useState<string[]>([]);
  const [reportRows, setReportRows] = useState<Record<string, unknown>[]>([]);
  const [runningReport, setRunningReport] = useState(false);

  // Policies
  const [noticeDays, setNoticeDays] = useState(30);
  const [defaultDepositRupees, setDefaultDepositRupees] = useState(10000);
  const [requireGuardian, setRequireGuardian] = useState(false);
  const [supportPhone, setSupportPhone] = useState("");
  const [supportEmail, setSupportEmail] = useState("");
  const [brandTagline, setBrandTagline] = useState("");
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [subscription, setSubscription] = useState<{
    plan: "STARTER" | "GROWTH" | "ENTERPRISE";
    subscriptionStatus: string;
    maxProperties: number;
    maxBeds: number;
  } | null>(null);
  const [subUsage, setSubUsage] = useState({ properties: 0, beds: 0 });
  const [updatingPlan, setUpdatingPlan] = useState(false);

  const loadAnalytics = useCallback(async () => {
    try {
      const [aRes, pRes, sRes] = await Promise.all([
        fetch("/api/analytics"),
        canManagePolicies ? fetch("/api/policies") : Promise.resolve(null),
        canManagePolicies ? fetch("/api/subscription") : Promise.resolve(null),
      ]);
      if (aRes.ok) {
        const a = await aRes.json();
        setBenchmarks(a.propertyBenchmarks);
        setForecast(a.forecast);
        setExceptions(a.exceptions);
      }
      if (pRes?.ok) {
        const { policy } = await pRes.json();
        setNoticeDays(policy.noticePeriodDays ?? 30);
        setDefaultDepositRupees((policy.defaultDepositPaise ?? 1000000) / 100);
        setRequireGuardian(Boolean(policy.requireGuardianForLeave));
        setSupportPhone(policy.supportPhone ?? "");
        setSupportEmail(policy.supportEmail ?? "");
        setBrandTagline(policy.brandTagline ?? "");
      }
      if (sRes?.ok) {
        const s = await sRes.json();
        setSubscription(s.subscription);
        setSubUsage(s.usage);
      }
    } finally {
      setLoading(false);
    }
  }, [canManagePolicies]);

  async function updatePlan(plan: "STARTER" | "GROWTH" | "ENTERPRISE") {
    setUpdatingPlan(true);
    setError("");
    try {
      const res = await fetch("/api/subscription", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update plan");
        return;
      }
      setSubscription(data.subscription);
      setSuccessMsg(`Subscription switched to ${plan} plan.`);
    } finally {
      setUpdatingPlan(false);
    }
  }

  useEffect(() => {
    loadAnalytics();
  }, [loadAnalytics]);

  async function runReport() {
    setError("");
    setRunningReport(true);
    try {
      const res = await fetch(`/api/reports?dataset=${dataset}`);
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Not authorized for this dataset");
        setReportCols([]);
        setReportRows([]);
        return;
      }
      setReportCols(data.columns);
      setReportRows(data.rows);
    } finally {
      setRunningReport(false);
    }
  }

  function exportReportCsv() {
    if (reportRows.length === 0) return;
    const csv = [
      reportCols.join(","),
      ...reportRows.map((r) => reportCols.map((c) => JSON.stringify(r[c] ?? "")).join(",")),
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${dataset.toLowerCase()}-report-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function savePolicy(e: React.FormEvent) {
    e.preventDefault();
    setSavingPolicy(true);
    setError("");
    setSuccessMsg("");
    try {
      const res = await fetch("/api/policies", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          noticePeriodDays: Number(noticeDays),
          defaultDepositPaise: rupeesToPaise(Number(defaultDepositRupees)),
          requireGuardianForLeave: requireGuardian,
          supportPhone,
          supportEmail,
          brandTagline,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to save policy");
        return;
      }
      setSuccessMsg("Organization policy & branding saved.");
    } finally {
      setSavingPolicy(false);
    }
  }

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
          Analytics, Reports & Enterprise Policies
        </h1>
        <p className="text-sm text-zinc-500">
          Normalized property benchmarks, deterministic 30-day vacancy forecast, SLA exceptions, and RBAC report builder.
        </p>
      </div>

      {error && <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}
      {successMsg && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {successMsg}
        </div>
      )}

      <div className="flex gap-2 border-b border-zinc-200 mb-5 overflow-x-auto">
        {[
          { id: "benchmarks", label: "Benchmarks & Forecast", icon: BarChart3, visible: true },
          { id: "exceptions", label: `Exception Rules (${exceptions.length})`, icon: AlertTriangle, visible: true },
          { id: "reports", label: "Report Builder", icon: FileSpreadsheet, visible: allowedDatasets.length > 0 },
          { id: "policies", label: "Org Policies & Branding", icon: Sliders, visible: canManagePolicies },
        ]
          .filter((t) => t.visible)
          .map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id as typeof tab)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap flex items-center gap-1.5 transition ${
                tab === t.id
                  ? "border-zinc-950 text-zinc-950"
                  : "border-transparent text-zinc-500 hover:text-zinc-900"
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {loading ? (
        <>
          <KpiSkeletonGrid count={4} />
          <TableSkeleton rows={4} cols={5} />
        </>
      ) : (
        <>
          {tab === "benchmarks" && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white p-4 rounded-xl border border-zinc-200/80 shadow-xs">
                  <p className="text-xs text-zinc-500">Vacant Beds Now</p>
                  <p className="text-2xl font-semibold text-zinc-950 mt-1">{forecast.vacantNow}</p>
                </div>
                <div className="bg-white p-4 rounded-xl border border-zinc-200/80 shadow-xs">
                  <p className="text-xs text-zinc-500">Scheduled Exits (30d)</p>
                  <p className="text-2xl font-semibold text-zinc-950 mt-1">+{forecast.expectedDeparturesNext30Days}</p>
                </div>
                <div className="bg-white p-4 rounded-xl border border-zinc-200/80 shadow-xs">
                  <p className="text-xs text-zinc-500">Pending Admission Offers</p>
                  <p className="text-2xl font-semibold text-zinc-950 mt-1">-{forecast.pendingAdmissionOffers}</p>
                </div>
                <div className="bg-white p-4 rounded-xl border border-emerald-200 shadow-xs">
                  <p className="text-xs text-emerald-700">Projected Available (30d)</p>
                  <p className="text-2xl font-semibold text-emerald-900 mt-1">{forecast.projectedNetAvailable30Days}</p>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
                <table className="w-full text-sm text-left">
                  <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                    <tr>
                      <th className="px-4 py-3">Property</th>
                      <th className="px-4 py-3">Sellable / Physical</th>
                      <th className="px-4 py-3">Occupancy</th>
                      <th className="px-4 py-3">Collection Rate</th>
                      <th className="px-4 py-3 text-right">Rev / Sellable Bed</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {benchmarks.map((b) => (
                      <tr key={b.propertyId}>
                        <td className="px-4 py-3 font-medium text-zinc-900">{b.name} <span className="text-xs text-zinc-400">({b.city})</span></td>
                        <td className="px-4 py-3 text-zinc-700">{b.sellableBeds} / {b.physicalBeds}</td>
                        <td className="px-4 py-3 font-semibold text-zinc-900">{b.occupancyRate}%</td>
                        <td className="px-4 py-3 text-emerald-700 font-semibold">{b.collectionRate}%</td>
                        <td className="px-4 py-3 text-right font-semibold text-zinc-900">{formatINR(b.revenuePerSellableBedPaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "exceptions" && (
            <div className="space-y-2.5">
              {exceptions.length === 0 ? (
                <div className="bg-white p-8 rounded-xl border border-zinc-200 text-center text-sm text-zinc-500">
                  Zero active exceptions. All SLAs and dues are within policy.
                </div>
              ) : (
                exceptions.map((ex) => (
                  <div key={ex.id} className="bg-white p-4 rounded-xl border border-zinc-200/80 flex items-center justify-between shadow-xs">
                    <div>
                      <span className="text-[10px] font-mono font-semibold uppercase px-2 py-0.5 rounded bg-zinc-100 text-zinc-700 mr-2">
                        {ex.rule}
                      </span>
                      <span className="text-sm text-zinc-900">{ex.message}</span>
                    </div>
                    <span
                      className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                        ex.severity === "CRITICAL"
                          ? "bg-rose-100 text-rose-800"
                          : ex.severity === "HIGH"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-zinc-100 text-zinc-700"
                      }`}
                    >
                      {ex.severity}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "reports" && (
            <div className="space-y-4">
              <div className="bg-white p-4 rounded-xl border border-zinc-200/80 flex flex-wrap items-center gap-3 shadow-xs">
                <select
                  value={dataset}
                  onChange={(e) => setDataset(e.target.value as typeof dataset)}
                  className="px-3 py-2 border border-zinc-300 rounded-lg text-sm"
                >
                  {allowedDatasets.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </select>
                <LoadingButton loading={runningReport} onClick={runReport} className="px-4 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg">
                  Generate Preview
                </LoadingButton>
                {reportRows.length > 0 && (
                  <button onClick={exportReportCsv} className="px-4 py-2 bg-white border border-zinc-200 text-zinc-800 text-sm font-medium rounded-lg flex items-center gap-1.5">
                    <Download className="w-4 h-4" /> Export CSV ({reportRows.length})
                  </button>
                )}
              </div>

              {reportRows.length > 0 && (
                <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                      <tr>
                        {reportCols.map((c) => <th key={c} className="px-4 py-3">{c}</th>)}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-100">
                      {reportRows.map((row, idx) => (
                        <tr key={idx}>
                          {reportCols.map((c) => <td key={c} className="px-4 py-3 text-zinc-700">{String(row[c] ?? "")}</td>)}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {tab === "policies" && (
            <div className="space-y-6 max-w-xl">
              {subscription && (
                <div className="bg-white p-6 rounded-xl border border-zinc-200/80 shadow-xs space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h2 className="font-semibold text-sm text-zinc-950">Subscription Plan & Quotas</h2>
                      <p className="text-xs text-zinc-500">
                        Status: <span className="font-semibold text-emerald-700">{subscription.subscriptionStatus}</span> • Properties: {subUsage.properties}/{subscription.maxProperties} • Beds: {subUsage.beds}/{subscription.maxBeds}
                      </p>
                    </div>
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-zinc-950 text-white">
                      {subscription.plan}
                    </span>
                  </div>
                  {role === "OWNER" && (
                    <div className="flex gap-2 pt-1">
                      {(["STARTER", "GROWTH", "ENTERPRISE"] as const).map((p) => (
                        <LoadingButton
                          key={p}
                          loading={updatingPlan && subscription.plan !== p}
                          disabled={subscription.plan === p || updatingPlan}
                          onClick={() => updatePlan(p)}
                          className={`text-xs px-3 py-1.5 rounded-lg border ${
                            subscription.plan === p
                              ? "bg-zinc-100 text-zinc-500 border-zinc-200"
                              : "bg-white text-zinc-800 border-zinc-300 hover:bg-zinc-50"
                          }`}
                        >
                          {p}
                        </LoadingButton>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <form onSubmit={savePolicy} className="bg-white p-6 rounded-xl border border-zinc-200/80 shadow-xs space-y-4">
              <h2 className="font-semibold text-sm text-zinc-950">Organization Policy Template & Support Info</h2>
              <div className="grid grid-cols-2 gap-3">
                <FormField label="Notice Period (Days)" required>
                  <input type="number" value={noticeDays} onChange={(e) => setNoticeDays(Number(e.target.value))} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
                </FormField>
                <FormField label="Default Deposit (₹)" required>
                  <input type="number" value={defaultDepositRupees} onChange={(e) => setDefaultDepositRupees(Number(e.target.value))} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
                </FormField>
                <FormField label="Support Phone">
                  <input value={supportPhone} onChange={(e) => setSupportPhone(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
                </FormField>
                <FormField label="Support Email">
                  <input type="email" value={supportEmail} onChange={(e) => setSupportEmail(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
                </FormField>
              </div>
              <FormField label="Brand Tagline">
                <input value={brandTagline} onChange={(e) => setBrandTagline(e.target.value)} placeholder="Safe, transparent student living" className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
              </FormField>
              <label className="flex items-center gap-2 text-xs text-zinc-700">
                <input type="checkbox" checked={requireGuardian} onChange={(e) => setRequireGuardian(e.target.checked)} />
                Require Guardian Approval by Default for Out-Passes
              </label>
              <LoadingButton type="submit" loading={savingPolicy} className="px-5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg">
                Save Policy
              </LoadingButton>
            </form>
            </div>
          )}
        </>
      )}
    </>
  );
}
