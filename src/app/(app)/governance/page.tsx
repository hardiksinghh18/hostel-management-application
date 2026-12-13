"use client";

import React, { useEffect, useState, useCallback } from "react";
import { formatINR, rupeesToPaise } from "@/lib/currency";
import { TableSkeleton } from "@/components/Skeleton";
import { Modal } from "@/components/Modal";
import { FormField } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { useCurrentUser } from "@/components/AppShell";
import { CheckCircle2, Plus, ShieldCheck, UserPlus, GraduationCap, Clock, KeyRound } from "lucide-react";

export default function GovernancePage() {
  const currentUser = useCurrentUser();
  const role = currentUser?.role ?? "";
  const canAccessApprovals = role === "OWNER" || role === "ADMIN" || role === "ACCOUNTANT";
  const canAccessEnquiries = role === "OWNER" || role === "ADMIN";
  const canAccessAdmissions = role === "OWNER" || role === "ADMIN" || role === "WARDEN";
  const canAccessShifts = role === "OWNER" || role === "ADMIN" || role === "WARDEN";
  const canAccessHealth = role === "SAFEGUARDING" || role === "WARDEN" || role === "ADMIN";
  const canManageApiKeys = role === "OWNER" || role === "ADMIN";
  const canFetchStaff = role === "OWNER" || role === "ADMIN";
  const canFetchProps = role === "OWNER" || role === "ADMIN" || role === "ACCOUNTANT" || role === "MAINTENANCE";
  const canFetchResidents = role === "OWNER" || role === "ADMIN" || role === "ACCOUNTANT";

  const [tab, setTab] = useState<"approvals" | "enquiries" | "admissions" | "shifts" | "health">(
    canAccessApprovals ? "approvals" : "health"
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [properties, setProperties] = useState<{ id: string; name: string }[]>([]);
  const [propertyId, setPropertyId] = useState("");
  const [residents, setResidents] = useState<{ id: string; fullName: string }[]>([]);
  const [staff, setStaff] = useState<{ id: string; name: string; role: string }[]>([]);

  const [approvals, setApprovals] = useState<{ id: string; requestType: string; amountPaise: number; reason: string; status: string; createdAt: string }[]>([]);
  const [enquiries, setEnquiries] = useState<{ id: string; prospectName: string; phone: string; preferredMoveIn: string | null; status: string; property: { name: string } }[]>([]);
  const [admissions, setAdmissions] = useState<{ id: string; applicantName: string; phone: string; academicSession: string; roomPreference: string; status: string }[]>([]);
  const [shifts, setShifts] = useState<{ id: string; shiftDate: string; shiftWindow: string; handoverNotes: string | null; acknowledged: boolean; user: { name: string; role: string } }[]>([]);
  const [healthRecords, setHealthRecords] = useState<{ id: string; bloodGroup: string | null; allergies: string | null; emergencyInstructions: string | null; resident: { fullName: string } }[]>([]);
  const [apiKeys, setApiKeys] = useState<{ id: string; name: string; keyPrefix: string; isActive: boolean }[]>([]);

  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [showEnquiryModal, setShowEnquiryModal] = useState(false);
  const [showAdmissionModal, setShowAdmissionModal] = useState(false);
  const [showShiftModal, setShowShiftModal] = useState(false);
  const [showHealthModal, setShowHealthModal] = useState(false);
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Forms
  const [appType, setAppType] = useState<"REFUND" | "DISCOUNT" | "LEDGER_ADJUSTMENT">("DISCOUNT");
  const [appAmount, setAppAmount] = useState(1000);
  const [appReason, setAppReason] = useState("");

  const [enqName, setEnqName] = useState("");
  const [enqPhone, setEnqPhone] = useState("");
  const [enqMoveIn, setEnqMoveIn] = useState("2027-01-01");

  const [admName, setAdmName] = useState("");
  const [admPhone, setAdmPhone] = useState("");
  const [admSession, setAdmSession] = useState("2026-27 Sem 2");

  const [shiftUserId, setShiftUserId] = useState("");
  const [shiftWindow, setShiftWindow] = useState<"MORNING" | "EVENING" | "NIGHT">("EVENING");
  const [shiftNotes, setShiftNotes] = useState("");

  const [hResidentId, setHResidentId] = useState("");
  const [hBlood, setHBlood] = useState("O+");
  const [hAllergies, setHAllergies] = useState("");
  const [hInstr, setHInstr] = useState("");

  const [keyName, setKeyName] = useState("");

  const today = new Date().toISOString().slice(0, 10);

  const loadAll = useCallback(async () => {
    try {
      const [pRes, rRes, sRes, apRes, eqRes, adRes, shRes, heRes, kRes] = await Promise.all([
        canFetchProps ? fetch("/api/properties") : Promise.resolve(null),
        canFetchResidents ? fetch("/api/residents") : Promise.resolve(null),
        canFetchStaff ? fetch("/api/staff") : Promise.resolve(null),
        canAccessApprovals ? fetch("/api/approvals") : Promise.resolve(null),
        canAccessEnquiries ? fetch("/api/enquiries") : Promise.resolve(null),
        canAccessAdmissions ? fetch("/api/admissions") : Promise.resolve(null),
        canAccessShifts ? fetch("/api/shifts") : Promise.resolve(null),
        canAccessHealth ? fetch("/api/health") : Promise.resolve(null),
        canManageApiKeys ? fetch("/api/integrations/keys") : Promise.resolve(null),
      ]);
      if (pRes?.ok) {
        const p = await pRes.json();
        setProperties(p.properties);
        if (p.properties.length > 0 && !propertyId) setPropertyId(p.properties[0].id);
      }
      if (rRes?.ok) {
        const r = await rRes.json();
        setResidents(r.residents);
        if (r.residents.length > 0 && !hResidentId) setHResidentId(r.residents[0].id);
      }
      if (sRes?.ok) {
        const s = await sRes.json();
        setStaff(s.staff);
        if (s.staff.length > 0 && !shiftUserId) setShiftUserId(s.staff[0].id);
      }
      if (apRes?.ok) setApprovals((await apRes.json()).requests);
      if (eqRes?.ok) setEnquiries((await eqRes.json()).enquiries);
      if (adRes?.ok) setAdmissions((await adRes.json()).applications);
      if (shRes?.ok) setShifts((await shRes.json()).shifts);
      if (heRes?.ok) setHealthRecords((await heRes.json()).records);
      if (kRes?.ok) setApiKeys((await kRes.json()).keys);
    } finally {
      setLoading(false);
    }
  }, [
    propertyId,
    hResidentId,
    shiftUserId,
    canFetchProps,
    canFetchResidents,
    canFetchStaff,
    canAccessApprovals,
    canAccessEnquiries,
    canAccessAdmissions,
    canAccessShifts,
    canAccessHealth,
    canManageApiKeys,
  ]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function submitApproval(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/approvals", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          requestType: appType,
          amountPaise: rupeesToPaise(Number(appAmount)),
          reason: appReason,
        }),
      });
      if (!res.ok) {
        setError((await res.json()).error || "Failed");
        return;
      }
      setShowApprovalModal(false);
      setAppReason("");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function decideApproval(id: string, decision: "APPROVED" | "REJECTED") {
    setBusyId(`ap:${id}:${decision}`);
    setError("");
    try {
      const res = await fetch("/api/approvals", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, decision }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Decision failed");
        return;
      }
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function submitEnquiry(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/enquiries", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          prospectName: enqName,
          phone: enqPhone,
          preferredMoveIn: enqMoveIn,
        }),
      });
      if (!res.ok) {
        setError((await res.json()).error || "Failed");
        return;
      }
      setShowEnquiryModal(false);
      setEnqName("");
      setEnqPhone("");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function convertLead(id: string) {
    setBusyId(`lead:${id}`);
    setError("");
    try {
      const res = await fetch("/api/enquiries", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, convertToResident: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Conversion failed");
        return;
      }
      setSuccessMsg("Lead converted to Resident profile without duplicate entry.");
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function submitAdmission(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/admissions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          applicantName: admName,
          phone: admPhone,
          academicSession: admSession,
        }),
      });
      if (!res.ok) {
        setError((await res.json()).error || "Failed");
        return;
      }
      setShowAdmissionModal(false);
      setAdmName("");
      setAdmPhone("");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function updateAdmission(id: string, status: "WAITLISTED" | "OFFERED" | "ACCEPTED") {
    setBusyId(`adm:${id}:${status}`);
    try {
      await fetch("/api/admissions", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status }),
      });
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function submitShift(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/shifts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          userId: shiftUserId,
          shiftDate: today,
          shiftWindow,
          handoverNotes: shiftNotes,
        }),
      });
      if (!res.ok) {
        setError((await res.json()).error || "Failed");
        return;
      }
      setShowShiftModal(false);
      setShiftNotes("");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function ackShift(id: string) {
    setBusyId(`sh:${id}`);
    try {
      await fetch("/api/shifts", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, acknowledged: true }),
      });
      await loadAll();
    } finally {
      setBusyId(null);
    }
  }

  async function submitHealth(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          residentId: hResidentId,
          bloodGroup: hBlood,
          allergies: hAllergies,
          emergencyInstructions: hInstr,
        }),
      });
      if (!res.ok) {
        setError((await res.json()).error || "Access denied or invalid input");
        return;
      }
      setShowHealthModal(false);
      setHAllergies("");
      setHInstr("");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function createApiKey(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/integrations/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: keyName }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed");
        return;
      }
      setShowKeyModal(false);
      setKeyName("");
      setSuccessMsg(`API Key generated (copy now, shown once): ${data.rawKey}`);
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
            Governance, Admissions & Integrations
          </h1>
          <p className="text-sm text-zinc-500">
            Maker-checker approvals, vacancy leads, academic admissions, shift handovers, health records, and API keys.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {tab === "approvals" && canAccessApprovals && (
            <button onClick={() => setShowApprovalModal(true)} className="px-3.5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Request Approval
            </button>
          )}
          {tab === "enquiries" && canAccessEnquiries && (
            <button onClick={() => setShowEnquiryModal(true)} className="px-3.5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Add Enquiry
            </button>
          )}
          {tab === "admissions" && canAccessAdmissions && (
            <button onClick={() => setShowAdmissionModal(true)} className="px-3.5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> New Application
            </button>
          )}
          {tab === "shifts" && canAccessShifts && (
            <button onClick={() => setShowShiftModal(true)} className="px-3.5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Assign Shift
            </button>
          )}
          {tab === "health" && (
            <>
              {canAccessHealth && (
                <button onClick={() => setShowHealthModal(true)} className="px-3.5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg flex items-center gap-1.5">
                  <Plus className="w-4 h-4" /> Update Health Record
                </button>
              )}
              {canManageApiKeys && (
                <button onClick={() => setShowKeyModal(true)} className="px-3.5 py-2 bg-white border border-zinc-200 text-zinc-800 text-sm font-medium rounded-lg flex items-center gap-1.5">
                  <KeyRound className="w-4 h-4" /> New API Key
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {error && <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}
      {successMsg && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2 font-mono text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" /> {successMsg}
        </div>
      )}

      <div className="flex gap-2 border-b border-zinc-200 mb-5 overflow-x-auto">
        {[
          { id: "approvals", label: "Maker-Checker", icon: ShieldCheck, visible: canAccessApprovals },
          { id: "enquiries", label: "Vacancy Leads", icon: UserPlus, visible: canAccessEnquiries },
          { id: "admissions", label: "Admissions", icon: GraduationCap, visible: canAccessAdmissions },
          { id: "shifts", label: "Shift Handover", icon: Clock, visible: canAccessShifts },
          { id: "health", label: "Health & API Keys", icon: KeyRound, visible: canAccessHealth || canManageApiKeys },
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

      {/* Modals */}
      <Modal open={showApprovalModal} onClose={() => setShowApprovalModal(false)} title="Create Maker-Checker Request" maxWidthClass="max-w-md">
        <form onSubmit={submitApproval} className="space-y-4">
          <FormField label="Request Type" required>
            <select value={appType} onChange={(e) => setAppType(e.target.value as typeof appType)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              <option value="DISCOUNT">Fee Discount</option>
              <option value="REFUND">Deposit Refund</option>
              <option value="LEDGER_ADJUSTMENT">Ledger Adjustment</option>
            </select>
          </FormField>
          <FormField label="Amount (₹)" required>
            <input type="number" value={appAmount} onChange={(e) => setAppAmount(Number(e.target.value))} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Reason" required>
            <input required value={appReason} onChange={(e) => setAppReason(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowApprovalModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Submit Request</LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showEnquiryModal} onClose={() => setShowEnquiryModal(false)} title="Log Vacancy Enquiry" maxWidthClass="max-w-md">
        <form onSubmit={submitEnquiry} className="space-y-4">
          <FormField label="Prospect Name" required>
            <input required value={enqName} onChange={(e) => setEnqName(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Phone" required>
            <input required value={enqPhone} onChange={(e) => setEnqPhone(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Preferred Move-In">
            <input type="date" value={enqMoveIn} onChange={(e) => setEnqMoveIn(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowEnquiryModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Save Lead</LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showAdmissionModal} onClose={() => setShowAdmissionModal(false)} title="New Academic Admission Application" maxWidthClass="max-w-md">
        <form onSubmit={submitAdmission} className="space-y-4">
          <FormField label="Applicant Name" required>
            <input required value={admName} onChange={(e) => setAdmName(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Phone" required>
            <input required value={admPhone} onChange={(e) => setAdmPhone(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Academic Session" required>
            <input required value={admSession} onChange={(e) => setAdmSession(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAdmissionModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Create Application</LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showShiftModal} onClose={() => setShowShiftModal(false)} title="Assign Staff Shift & Handover" maxWidthClass="max-w-md">
        <form onSubmit={submitShift} className="space-y-4">
          <FormField label="Staff Member" required>
            <select value={shiftUserId} onChange={(e) => setShiftUserId(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.role})</option>)}
            </select>
          </FormField>
          <FormField label="Shift Window" required>
            <select value={shiftWindow} onChange={(e) => setShiftWindow(e.target.value as typeof shiftWindow)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              <option value="MORNING">Morning</option>
              <option value="EVENING">Evening</option>
              <option value="NIGHT">Night</option>
            </select>
          </FormField>
          <FormField label="Handover Notes">
            <textarea rows={2} value={shiftNotes} onChange={(e) => setShiftNotes(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowShiftModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Assign Shift</LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showHealthModal} onClose={() => setShowHealthModal(false)} title="Update Restricted Health Record" maxWidthClass="max-w-md">
        <form onSubmit={submitHealth} className="space-y-4">
          <FormField label="Resident" required>
            <select value={hResidentId} onChange={(e) => setHResidentId(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              {residents.map((r) => <option key={r.id} value={r.id}>{r.fullName}</option>)}
            </select>
          </FormField>
          <FormField label="Blood Group">
            <input value={hBlood} onChange={(e) => setHBlood(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Allergies">
            <input placeholder="e.g. Peanuts, Penicillin" value={hAllergies} onChange={(e) => setHAllergies(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Emergency Instructions">
            <textarea rows={2} value={hInstr} onChange={(e) => setHInstr(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowHealthModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Save Record</LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showKeyModal} onClose={() => setShowKeyModal(false)} title="Generate Scoped API Key" maxWidthClass="max-w-sm">
        <form onSubmit={createApiKey} className="space-y-4">
          <FormField label="Integration Name" required>
            <input required placeholder="e.g. Tally ERP Sync" value={keyName} onChange={(e) => setKeyName(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowKeyModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Generate</LoadingButton>
          </div>
        </form>
      </Modal>

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : (
        <>
          {tab === "approvals" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Amount</th>
                    <th className="px-4 py-3">Reason</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Checker Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {approvals.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-medium text-zinc-900">{a.requestType}</td>
                      <td className="px-4 py-3 font-semibold text-zinc-900">{formatINR(a.amountPaise)}</td>
                      <td className="px-4 py-3 text-zinc-600">{a.reason}</td>
                      <td className="px-4 py-3"><span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-zinc-100">{a.status}</span></td>
                      <td className="px-4 py-3 text-right">
                        {a.status === "PENDING" && (
                          <div className="inline-flex gap-1.5">
                            <LoadingButton loading={busyId === `ap:${a.id}:APPROVED`} onClick={() => decideApproval(a.id, "APPROVED")} className="text-xs px-2.5 py-1 rounded bg-emerald-600 text-white">Approve</LoadingButton>
                            <LoadingButton loading={busyId === `ap:${a.id}:REJECTED`} onClick={() => decideApproval(a.id, "REJECTED")} className="text-xs px-2.5 py-1 rounded border border-rose-200 text-rose-700">Reject</LoadingButton>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "enquiries" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Prospect</th>
                    <th className="px-4 py-3">Property</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {enquiries.map((e) => (
                    <tr key={e.id}>
                      <td className="px-4 py-3"><p className="font-medium text-zinc-900">{e.prospectName}</p><p className="text-xs text-zinc-500">{e.phone}</p></td>
                      <td className="px-4 py-3 text-zinc-600">{e.property.name}</td>
                      <td className="px-4 py-3"><span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-zinc-100">{e.status}</span></td>
                      <td className="px-4 py-3 text-right">
                        {e.status !== "CONVERTED" && (
                          <LoadingButton loading={busyId === `lead:${e.id}`} onClick={() => convertLead(e.id)} className="text-xs px-3 py-1.5 rounded bg-zinc-950 text-white">
                            Convert to Resident
                          </LoadingButton>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "admissions" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Applicant</th>
                    <th className="px-4 py-3">Session</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {admissions.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3"><p className="font-medium text-zinc-900">{a.applicantName}</p><p className="text-xs text-zinc-500">{a.phone}</p></td>
                      <td className="px-4 py-3 text-zinc-700">{a.academicSession}</td>
                      <td className="px-4 py-3"><span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-zinc-100">{a.status}</span></td>
                      <td className="px-4 py-3 text-right">
                        <div className="inline-flex gap-1.5">
                          {a.status === "APPLIED" && (
                            <LoadingButton loading={busyId === `adm:${a.id}:OFFERED`} onClick={() => updateAdmission(a.id, "OFFERED")} className="text-xs px-2.5 py-1 rounded bg-zinc-950 text-white">Send Offer</LoadingButton>
                          )}
                          {a.status === "OFFERED" && (
                            <LoadingButton loading={busyId === `adm:${a.id}:ACCEPTED`} onClick={() => updateAdmission(a.id, "ACCEPTED")} className="text-xs px-2.5 py-1 rounded bg-emerald-600 text-white">Mark Accepted</LoadingButton>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "shifts" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Staff</th>
                    <th className="px-4 py-3">Date / Window</th>
                    <th className="px-4 py-3">Handover Notes</th>
                    <th className="px-4 py-3 text-right">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {shifts.map((s) => (
                    <tr key={s.id}>
                      <td className="px-4 py-3 font-medium text-zinc-900">{s.user.name} <span className="text-xs text-zinc-400">({s.user.role})</span></td>
                      <td className="px-4 py-3 text-zinc-700">{s.shiftDate} • {s.shiftWindow}</td>
                      <td className="px-4 py-3 text-zinc-600">{s.handoverNotes || "—"}</td>
                      <td className="px-4 py-3 text-right">
                        {s.acknowledged ? (
                          <span className="text-xs font-medium text-emerald-700">Acknowledged</span>
                        ) : (
                          <LoadingButton loading={busyId === `sh:${s.id}`} onClick={() => ackShift(s.id)} className="text-xs px-2.5 py-1 rounded bg-zinc-950 text-white">Acknowledge</LoadingButton>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "health" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {canAccessHealth && (
                <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs space-y-3">
                  <h2 className="font-semibold text-sm text-zinc-950">Restricted Health & Welfare Records</h2>
                  {healthRecords.length === 0 ? (
                    <p className="text-xs text-zinc-500">No health records yet.</p>
                  ) : (
                    healthRecords.map((h) => (
                      <div key={h.id} className="p-3 rounded-lg bg-zinc-50 border border-zinc-200/70">
                        <p className="text-sm font-medium text-zinc-900">{h.resident.fullName} ({h.bloodGroup || "N/A"})</p>
                        <p className="text-xs text-zinc-600">Allergies: {h.allergies || "None"}</p>
                        <p className="text-xs text-zinc-500">{h.emergencyInstructions}</p>
                      </div>
                    ))
                  )}
                </div>
              )}

              {canManageApiKeys && (
                <div className="bg-white p-5 rounded-xl border border-zinc-200/80 shadow-xs space-y-3">
                  <h2 className="font-semibold text-sm text-zinc-950">Scoped Integration API Keys</h2>
                  {apiKeys.length === 0 ? (
                    <p className="text-xs text-zinc-500">No API keys generated yet.</p>
                  ) : (
                    apiKeys.map((k) => (
                      <div key={k.id} className="p-3 rounded-lg bg-zinc-50 border border-zinc-200/70 flex justify-between items-center">
                        <div>
                          <p className="text-sm font-medium text-zinc-900">{k.name}</p>
                          <p className="text-xs font-mono text-zinc-500">{k.keyPrefix}••••••••</p>
                        </div>
                        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${k.isActive ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
                          {k.isActive ? "Active" : "Revoked"}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </>
  );
}
