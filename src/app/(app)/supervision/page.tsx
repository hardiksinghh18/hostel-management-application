"use client";

import React, { useEffect, useState, useCallback } from "react";
import { TableSkeleton } from "@/components/Skeleton";
import { Modal } from "@/components/Modal";
import { FormField, inputTone } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { useCurrentUser } from "@/components/AppShell";
import { CheckCircle2, DoorOpen, ShieldAlert, UserCheck, Users, Plus } from "lucide-react";

interface LeavePass {
  id: string;
  passCode: string;
  destination: string;
  reason: string;
  departureTime: string;
  expectedReturn: string;
  status: string;
  requiresGuardian: boolean;
  guardianApproved: boolean;
  resident: { id: string; fullName: string; phone: string };
}

interface VisitorItem {
  id: string;
  visitorName: string;
  visitorPhone: string;
  purpose: string;
  status: string;
  entryAt: string | null;
  exitAt: string | null;
  resident: { fullName: string } | null;
}

interface AttendanceItem {
  id: string;
  status: string;
  sessionDate: string;
  sessionType: string;
  resident: { id: string; fullName: string; phone: string };
}

interface IncidentItem {
  id: string;
  title: string;
  description: string;
  severity: string;
  status: string;
  isConfidential: boolean;
  createdAt: string;
}

interface GuardianLinkItem {
  id: string;
  relationship: string;
  isRevoked: boolean;
  guardian: { name: string; email: string };
  resident: { fullName: string };
}

export default function SupervisionPage() {
  const currentUser = useCurrentUser();
  const role = currentUser?.role ?? "";
  const canManageLeave = role === "OWNER" || role === "ADMIN" || role === "WARDEN";
  const canAccessGate = role === "OWNER" || role === "ADMIN" || role === "WARDEN" || role === "SECURITY";
  const canAccessAttendance = role === "OWNER" || role === "ADMIN" || role === "WARDEN";
  const canAccessSafeguarding = role === "OWNER" || role === "ADMIN" || role === "WARDEN" || role === "SAFEGUARDING";
  const canFetchProps = true;
  const canFetchResidents = role === "OWNER" || role === "ADMIN" || role === "WARDEN" || role === "SAFEGUARDING";

  const [tab, setTab] = useState<"gate" | "attendance" | "visitors" | "safeguarding">(
    role === "SAFEGUARDING" ? "safeguarding" : "gate"
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [properties, setProperties] = useState<{ id: string; name: string }[]>([]);
  const [propertyId, setPropertyId] = useState("");
  const [residents, setResidents] = useState<{ id: string; fullName: string }[]>([]);

  const [passes, setPasses] = useState<LeavePass[]>([]);
  const [visitors, setVisitors] = useState<VisitorItem[]>([]);
  const [attendance, setAttendance] = useState<AttendanceItem[]>([]);
  const [unexplainedAbsences, setUnexplainedAbsences] = useState<{ id: string; resident: { fullName: string } }[]>([]);
  const [incidents, setIncidents] = useState<IncidentItem[]>([]);
  const [guardianLinks, setGuardianLinks] = useState<GuardianLinkItem[]>([]);

  // Gate verifier
  const [verifyCode, setVerifyCode] = useState("");
  const [verifying, setVerifying] = useState(false);

  // Modals
  const [showLeaveModal, setShowLeaveModal] = useState(false);
  const [showVisitorModal, setShowVisitorModal] = useState(false);
  const [showIncidentModal, setShowIncidentModal] = useState(false);
  const [showGuardianModal, setShowGuardianModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Leave form
  const [leaveResidentId, setLeaveResidentId] = useState("");
  const [destination, setDestination] = useState("");
  const [leaveReason, setLeaveReason] = useState("");
  const [requiresGuardian, setRequiresGuardian] = useState(false);

  // Visitor form
  const [visitorName, setVisitorName] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  const [visitorPurpose, setVisitorPurpose] = useState("");
  const [visitorStatus, setVisitorStatus] = useState<"CHECKED_IN" | "DENIED">("CHECKED_IN");

  // Incident form
  const [incTitle, setIncTitle] = useState("");
  const [incDesc, setIncDesc] = useState("");
  const [incSeverity, setIncSeverity] = useState<"LOW" | "MEDIUM" | "HIGH" | "CRITICAL">("HIGH");

  // Guardian link form
  const [gResidentId, setGResidentId] = useState("");
  const [gName, setGName] = useState("");
  const [gEmail, setGEmail] = useState("");
  const [gRelation, setGRelation] = useState("Parent");

  const today = new Date().toISOString().slice(0, 10);

  const loadAll = useCallback(async () => {
    try {
      const [propRes, resRes, passRes, visRes, incRes, guardRes] = await Promise.all([
        canFetchProps ? fetch("/api/properties") : Promise.resolve(null),
        canFetchResidents ? fetch("/api/residents?status=ACTIVE") : Promise.resolve(null),
        canAccessGate ? fetch("/api/leave-passes") : Promise.resolve(null),
        canAccessGate ? fetch("/api/visitors") : Promise.resolve(null),
        canAccessSafeguarding ? fetch("/api/safeguarding") : Promise.resolve(null),
        canManageLeave ? fetch("/api/guardian") : Promise.resolve(null),
      ]);
      let activeProp = propertyId;
      if (propRes?.ok) {
        const p = await propRes.json();
        setProperties(p.properties);
        if (p.properties.length > 0 && !activeProp) {
          activeProp = p.properties[0].id;
          setPropertyId(activeProp);
        }
      }
      if (resRes?.ok) {
        const r = await resRes.json();
        setResidents(r.residents);
        if (r.residents.length > 0 && !leaveResidentId) {
          setLeaveResidentId(r.residents[0].id);
          setGResidentId(r.residents[0].id);
        }
      }
      if (passRes?.ok) setPasses((await passRes.json()).passes);
      if (visRes?.ok) setVisitors((await visRes.json()).visitors);
      if (incRes?.ok) setIncidents((await incRes.json()).incidents);
      if (guardRes?.ok) setGuardianLinks((await guardRes.json()).links);

      if (activeProp && canAccessAttendance) {
        const attRes = await fetch(`/api/attendance?propertyId=${activeProp}&date=${today}`);
        if (attRes.ok) {
          const attData = await attRes.json();
          setAttendance(attData.records);
          setUnexplainedAbsences(attData.unexplainedAbsences);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [propertyId, leaveResidentId, today, canFetchProps, canFetchResidents, canAccessGate, canAccessSafeguarding, canManageLeave, canAccessAttendance]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function handleVerifyPass(action: "EXIT" | "RETURN") {
    if (!verifyCode.trim()) return;
    setError("");
    setSuccessMsg("");
    setVerifying(true);
    try {
      const res = await fetch("/api/leave-passes/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passCode: verifyCode, action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Verification failed");
        return;
      }
      setVerifyCode("");
      setSuccessMsg(
        action === "EXIT"
          ? `Exit logged for ${data.pass.resident.fullName} (${data.pass.passCode}).`
          : `Return logged for ${data.pass.resident.fullName}${data.overdue ? " (OVERDUE)" : ""}.`
      );
      await loadAll();
    } finally {
      setVerifying(false);
    }
  }

  async function handlePassDecision(id: string, action: "APPROVE" | "REJECT" | "REVOKE") {
    setBusyId(`${id}:${action}`);
    setError("");
    try {
      const res = await fetch(`/api/leave-passes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Action failed");
        return;
      }
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateLeave(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const now = new Date();
      const later = new Date(now.getTime() + 6 * 60 * 60 * 1000);
      const res = await fetch("/api/leave-passes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          residentId: leaveResidentId,
          destination,
          reason: leaveReason,
          departureTime: now.toISOString(),
          expectedReturn: later.toISOString(),
          requiresGuardian,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to issue leave pass");
        return;
      }
      setShowLeaveModal(false);
      setDestination("");
      setLeaveReason("");
      setSuccessMsg(`Leave pass ${data.pass.passCode} created.`);
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleMarkAttendance(residentId: string, status: "PRESENT" | "ABSENT" | "ON_LEAVE") {
    if (!propertyId) return;
    setBusyId(`att:${residentId}:${status}`);
    try {
      await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          residentId,
          sessionDate: today,
          sessionType: "EVENING",
          status,
        }),
      });
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function handleLogVisitor(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/visitors", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          visitorName,
          visitorPhone,
          purpose: visitorPurpose,
          status: visitorStatus,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to log visitor");
        return;
      }
      setShowVisitorModal(false);
      setVisitorName("");
      setVisitorPhone("");
      setVisitorPurpose("");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleVisitorCheckout(id: string) {
    setBusyId(`vis:${id}`);
    try {
      await fetch(`/api/visitors/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "CHECKED_OUT" }),
      });
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function handleCreateIncident(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/safeguarding", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          title: incTitle,
          description: incDesc,
          severity: incSeverity,
          isConfidential: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to report incident");
        return;
      }
      setShowIncidentModal(false);
      setIncTitle("");
      setIncDesc("");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleLinkGuardian(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/guardian", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          residentId: gResidentId,
          guardianName: gName,
          guardianEmail: gEmail,
          relationship: gRelation,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to link guardian");
        return;
      }
      setShowGuardianModal(false);
      setGName("");
      setGEmail("");
      setSuccessMsg("Guardian linked (initial password: Password123!).");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleToggleGuardian(linkId: string, isRevoked: boolean) {
    setBusyId(`guard:${linkId}`);
    try {
      await fetch("/api/guardian", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ linkId, isRevoked }),
      });
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Gate, Attendance & Safeguarding
          </h1>
          <p className="text-sm text-zinc-500">
            Single-use gate passes, roll calls with leave exclusion, visitor desk, and confidential safeguarding.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {canManageLeave && (
            <button
              onClick={() => setShowLeaveModal(true)}
              className="px-3.5 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" /> Issue Leave Pass
            </button>
          )}
          {canAccessGate && (
            <button
              onClick={() => setShowVisitorModal(true)}
              className="px-3.5 py-2 bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-800 text-sm font-medium rounded-lg flex items-center gap-1.5"
            >
              <Users className="w-4 h-4 text-zinc-500" /> Log Visitor
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}
      {successMsg && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {successMsg}
        </div>
      )}

      {/* Tabs */}
      <div className="flex gap-2 border-b border-zinc-200 mb-5 overflow-x-auto">
        {[
          { id: "gate", label: "Leave & Gate Desk", visible: canAccessGate },
          { id: "attendance", label: "Attendance & Roll Calls", visible: canAccessAttendance },
          { id: "visitors", label: "Visitor Log", visible: canAccessGate },
          { id: "safeguarding", label: "Safeguarding & Guardians", visible: canAccessSafeguarding },
        ]
          .filter((t) => t.visible)
          .map((t) => (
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

      {/* Modals */}
      <Modal open={showLeaveModal} onClose={() => setShowLeaveModal(false)} title="Create Leave & Gate Pass" maxWidthClass="max-w-md">
        <form onSubmit={handleCreateLeave} className="space-y-4">
          <FormField label="Resident" required>
            <select
              value={leaveResidentId}
              onChange={(e) => setLeaveResidentId(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm"
            >
              {residents.map((r) => (
                <option key={r.id} value={r.id}>{r.fullName}</option>
              ))}
            </select>
          </FormField>
          <FormField label="Destination" required>
            <input
              required
              placeholder="e.g. Home / Indiranagar"
              value={destination}
              onChange={(e) => setDestination(e.target.value)}
              className={`w-full px-3 py-2 border rounded-lg text-sm ${inputTone()}`}
            />
          </FormField>
          <FormField label="Reason" required>
            <input
              required
              placeholder="e.g. Weekend visit"
              value={leaveReason}
              onChange={(e) => setLeaveReason(e.target.value)}
              className={`w-full px-3 py-2 border rounded-lg text-sm ${inputTone()}`}
            />
          </FormField>
          <label className="flex items-center gap-2 text-xs text-zinc-700">
            <input
              type="checkbox"
              checked={requiresGuardian}
              onChange={(e) => setRequiresGuardian(e.target.checked)}
            />
            Require Guardian Approval First
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowLeaveModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} loadingText="Creating..." className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">
              Create Pass
            </LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showVisitorModal} onClose={() => setShowVisitorModal(false)} title="Log Visitor at Gate Desk" maxWidthClass="max-w-md">
        <form onSubmit={handleLogVisitor} className="space-y-4">
          <FormField label="Property" required>
            <select value={propertyId} onChange={(e) => setPropertyId(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              {properties.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          </FormField>
          <FormField label="Visitor Name" required>
            <input required value={visitorName} onChange={(e) => setVisitorName(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Visitor Phone" required>
            <input required value={visitorPhone} onChange={(e) => setVisitorPhone(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Purpose" required>
            <input required value={visitorPurpose} onChange={(e) => setVisitorPurpose(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Gate Decision" required>
            <select value={visitorStatus} onChange={(e) => setVisitorStatus(e.target.value as "CHECKED_IN" | "DENIED")} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              <option value="CHECKED_IN">Allow Entry (Check In)</option>
              <option value="DENIED">Deny Entry</option>
            </select>
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowVisitorModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} loadingText="Logging..." className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">
              Save Visitor
            </LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showIncidentModal} onClose={() => setShowIncidentModal(false)} title="Report Confidential Safeguarding Incident" maxWidthClass="max-w-md">
        <form onSubmit={handleCreateIncident} className="space-y-4">
          <FormField label="Title" required>
            <input required value={incTitle} onChange={(e) => setIncTitle(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Severity" required>
            <select value={incSeverity} onChange={(e) => setIncSeverity(e.target.value as typeof incSeverity)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="CRITICAL">Critical</option>
            </select>
          </FormField>
          <FormField label="Confidential Details" required>
            <textarea required rows={3} value={incDesc} onChange={(e) => setIncDesc(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowIncidentModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} loadingText="Reporting..." className="px-4 py-2 bg-rose-600 text-white text-sm rounded-lg">
              Submit Confidentially
            </LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showGuardianModal} onClose={() => setShowGuardianModal(false)} title="Link Verified Parent / Guardian" maxWidthClass="max-w-md">
        <form onSubmit={handleLinkGuardian} className="space-y-4">
          <FormField label="Resident" required>
            <select value={gResidentId} onChange={(e) => setGResidentId(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              {residents.map((r) => <option key={r.id} value={r.id}>{r.fullName}</option>)}
            </select>
          </FormField>
          <FormField label="Guardian Name" required>
            <input required value={gName} onChange={(e) => setGName(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Guardian Email" required>
            <input required type="email" value={gEmail} onChange={(e) => setGEmail(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Relationship" required>
            <input required value={gRelation} onChange={(e) => setGRelation(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowGuardianModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} loadingText="Linking..." className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">
              Link Guardian
            </LoadingButton>
          </div>
        </form>
      </Modal>

      {loading ? (
        <TableSkeleton rows={5} cols={5} />
      ) : (
        <>
          {tab === "gate" && (
            <div className="space-y-5">
              {/* Gate Pass Verification Bar */}
              <div className="bg-white p-4 rounded-xl border border-zinc-200/80 shadow-xs flex flex-col sm:flex-row items-center gap-3">
                <DoorOpen className="w-5 h-5 text-zinc-600 shrink-0" />
                <input
                  placeholder="Enter Gate Pass Code (e.g. GP-XXXXXX)"
                  value={verifyCode}
                  onChange={(e) => setVerifyCode(e.target.value)}
                  className="flex-1 w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm font-mono uppercase"
                />
                <div className="flex gap-2 w-full sm:w-auto">
                  <LoadingButton
                    loading={verifying}
                    onClick={() => handleVerifyPass("EXIT")}
                    className="flex-1 sm:flex-none px-4 py-2 bg-zinc-950 text-white text-xs font-medium rounded-lg"
                  >
                    Verify Exit
                  </LoadingButton>
                  <LoadingButton
                    loading={verifying}
                    onClick={() => handleVerifyPass("RETURN")}
                    className="flex-1 sm:flex-none px-4 py-2 bg-emerald-600 text-white text-xs font-medium rounded-lg"
                  >
                    Verify Return
                  </LoadingButton>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
                <table className="w-full text-sm text-left">
                  <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider border-b border-zinc-200/80">
                    <tr>
                      <th className="px-4 py-3">Pass Code</th>
                      <th className="px-4 py-3">Resident</th>
                      <th className="px-4 py-3">Destination</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {passes.map((p) => (
                      <tr key={p.id}>
                        <td className="px-4 py-3 font-mono text-xs font-semibold text-zinc-900">{p.passCode}</td>
                        <td className="px-4 py-3 font-medium text-zinc-900">{p.resident.fullName}</td>
                        <td className="px-4 py-3 text-zinc-600">
                          {p.destination} <span className="text-xs text-zinc-400">({p.reason})</span>
                        </td>
                        <td className="px-4 py-3">
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-800">
                            {p.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canManageLeave && (
                            <div className="inline-flex gap-1.5">
                            {(p.status === "PENDING_WARDEN" || p.status === "PENDING_GUARDIAN") && (
                              <>
                                <LoadingButton
                                  loading={busyId === `${p.id}:APPROVE`}
                                  onClick={() => handlePassDecision(p.id, "APPROVE")}
                                  className="text-xs px-2.5 py-1 rounded bg-emerald-600 text-white"
                                >
                                  Approve
                                </LoadingButton>
                                <LoadingButton
                                  loading={busyId === `${p.id}:REJECT`}
                                  onClick={() => handlePassDecision(p.id, "REJECT")}
                                  className="text-xs px-2.5 py-1 rounded border border-rose-200 text-rose-700"
                                >
                                  Reject
                                </LoadingButton>
                              </>
                            )}
                            {p.status === "APPROVED" && (
                              <LoadingButton
                                loading={busyId === `${p.id}:REVOKE`}
                                onClick={() => handlePassDecision(p.id, "REVOKE")}
                                className="text-xs px-2.5 py-1 rounded border border-rose-200 text-rose-700"
                              >
                                Revoke
                              </LoadingButton>
                            )}
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "attendance" && (
            <div className="space-y-4">
              {unexplainedAbsences.length > 0 && (
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                  <strong>Unexplained Absences Today ({today}):</strong>{" "}
                  {unexplainedAbsences.map((a) => a.resident.fullName).join(", ")} (residents on approved leave are automatically excluded).
                </div>
              )}
              <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
                <table className="w-full text-sm text-left">
                  <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider border-b border-zinc-200/80">
                    <tr>
                      <th className="px-4 py-3">Resident</th>
                      <th className="px-4 py-3">Today&apos;s Status ({today})</th>
                      <th className="px-4 py-3 text-right">Mark Roll Call</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {residents.map((r) => {
                      const rec = attendance.find((a) => a.resident.id === r.id);
                      return (
                        <tr key={r.id}>
                          <td className="px-4 py-3 font-medium text-zinc-900">{r.fullName}</td>
                          <td className="px-4 py-3">
                            <span className="text-xs font-semibold text-zinc-700">
                              {rec ? rec.status : "UNMARKED"}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-right">
                            <div className="inline-flex gap-1.5">
                              <LoadingButton
                                loading={busyId === `att:${r.id}:PRESENT`}
                                onClick={() => handleMarkAttendance(r.id, "PRESENT")}
                                className="text-xs px-2.5 py-1 rounded border border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                              >
                                Present
                              </LoadingButton>
                              <LoadingButton
                                loading={busyId === `att:${r.id}:ABSENT`}
                                onClick={() => handleMarkAttendance(r.id, "ABSENT")}
                                className="text-xs px-2.5 py-1 rounded border border-rose-200 text-rose-700 hover:bg-rose-50"
                              >
                                Absent
                              </LoadingButton>
                              <LoadingButton
                                loading={busyId === `att:${r.id}:ON_LEAVE`}
                                onClick={() => handleMarkAttendance(r.id, "ON_LEAVE")}
                                className="text-xs px-2.5 py-1 rounded border border-zinc-200 text-zinc-700 hover:bg-zinc-50"
                              >
                                On Leave
                              </LoadingButton>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === "visitors" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Visitor</th>
                    <th className="px-4 py-3">Purpose</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {visitors.map((v) => (
                    <tr key={v.id}>
                      <td className="px-4 py-3">
                        <p className="font-medium text-zinc-900">{v.visitorName}</p>
                        <p className="text-xs text-zinc-500">{v.visitorPhone}</p>
                      </td>
                      <td className="px-4 py-3 text-zinc-700">{v.purpose}</td>
                      <td className="px-4 py-3">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-800">
                          {v.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {v.status === "CHECKED_IN" && (
                          <LoadingButton
                            loading={busyId === `vis:${v.id}`}
                            onClick={() => handleVisitorCheckout(v.id)}
                            className="text-xs px-2.5 py-1 rounded bg-zinc-950 text-white"
                          >
                            Log Exit
                          </LoadingButton>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "safeguarding" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-semibold text-sm text-zinc-950 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-rose-600" /> Confidential Safeguarding Cases
                  </h2>
                  <button
                    onClick={() => setShowIncidentModal(true)}
                    className="text-xs px-3 py-1.5 bg-rose-600 text-white rounded-lg font-medium"
                  >
                    Report Incident
                  </button>
                </div>
                <div className="space-y-2.5">
                  {incidents.length === 0 ? (
                    <p className="text-xs text-zinc-500">No safeguarding incidents recorded.</p>
                  ) : (
                    incidents.map((inc) => (
                      <div key={inc.id} className="p-3 rounded-lg bg-zinc-50 border border-zinc-200/70">
                        <div className="flex justify-between">
                          <span className="text-xs font-semibold text-zinc-900">{inc.title}</span>
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-rose-100 text-rose-800">
                            {inc.severity}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-600 mt-1">{inc.description}</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {canManageLeave && (
                <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold text-sm text-zinc-950 flex items-center gap-2">
                      <UserCheck className="w-4 h-4 text-zinc-600" /> Verified Parent / Guardian Links
                    </h2>
                    <button
                      onClick={() => setShowGuardianModal(true)}
                      className="text-xs px-3 py-1.5 bg-zinc-950 text-white rounded-lg font-medium"
                    >
                      Link Guardian
                    </button>
                  </div>
                <div className="space-y-2">
                  {guardianLinks.map((g) => (
                    <div key={g.id} className="p-3 rounded-lg bg-zinc-50 border border-zinc-200/70 flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold text-zinc-900">
                          {g.guardian.name} ({g.relationship}) → {g.resident.fullName}
                        </p>
                        <p className="text-[11px] text-zinc-500">{g.guardian.email}</p>
                      </div>
                      <LoadingButton
                        loading={busyId === `guard:${g.id}`}
                        onClick={() => handleToggleGuardian(g.id, !g.isRevoked)}
                        className={`text-xs px-2.5 py-1 rounded border ${
                          g.isRevoked ? "border-emerald-200 text-emerald-700" : "border-rose-200 text-rose-700"
                        }`}
                      >
                        {g.isRevoked ? "Restore" : "Revoke"}
                      </LoadingButton>
                    </div>
                  ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
