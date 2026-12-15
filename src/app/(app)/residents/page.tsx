"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { TableSkeleton } from "@/components/Skeleton";
import { FormField, inputTone } from "@/components/FormField";
import { Modal } from "@/components/Modal";
import { LoadingButton } from "@/components/LoadingButton";
import {
  residentOnboardFormSchema,
  residentEditFormSchema,
  allocateBedFormSchema,
  transferBedFormSchema,
  validateWithZod,
  type FieldErrors,
} from "@/lib/validations";
import { UserPlus, Upload, ArrowRightLeft, BedDouble, CheckCircle2, Pencil, FileText, Trash2, Download, Eye } from "lucide-react";

interface PropertyOption {
  id: string;
  name: string;
}

interface VacantBed {
  id: string;
  bedCode: string;
  roomNumber: string;
  monthlyRentPaise: number;
}

interface ResidentItem {
  id: string;
  fullName: string;
  phone: string;
  email: string | null;
  emergencyContactName: string;
  emergencyContactPhone: string;
  kycStatus: "PENDING" | "VERIFIED" | "REJECTED";
  agreementSigned: boolean;
  creditBalancePaise?: number;
  status: string;
  property: { id: string; name: string };
  stays: {
    id: string;
    status: string;
    holdExpiresAt?: string | null;
    noticeDate?: string | null;
    bed: { id: string; bedCode: string; room: { roomNumber: string } };
  }[];
  documents?: DocItem[];
}

interface DocItem {
  id: string;
  docType: "AADHAAR" | "PAN" | "PASSPORT" | "AGREEMENT" | "OTHER";
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  contentBase64?: string;
  createdAt: string;
}

export default function ResidentsPage() {
  const [residents, setResidents] = useState<ResidentItem[]>([]);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [vacantBeds, setVacantBeds] = useState<VacantBed[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [onboardErrors, setOnboardErrors] = useState<FieldErrors>({});
  const [modalErrors, setModalErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);

  const [showOnboard, setShowOnboard] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [allocateTarget, setAllocateTarget] = useState<ResidentItem | null>(null);
  const [transferTarget, setTransferTarget] = useState<ResidentItem | null>(null);
  const [viewTarget, setViewTarget] = useState<ResidentItem | null>(null);
  const [editTarget, setEditTarget] = useState<ResidentItem | null>(null);
  const [editFullName, setEditFullName] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editEmergencyName, setEditEmergencyName] = useState("");
  const [editEmergencyPhone, setEditEmergencyPhone] = useState("");
  const [editKycStatus, setEditKycStatus] = useState<"PENDING" | "VERIFIED" | "REJECTED">("PENDING");
  const [editAgreementSigned, setEditAgreementSigned] = useState(false);
  const [editErrors, setEditErrors] = useState<FieldErrors>({});
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [docType, setDocType] = useState<DocItem["docType"]>("AGREEMENT");
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [allocateMode, setAllocateMode] = useState<"ALLOCATE" | "RESERVE">("ALLOCATE");
  const [csvBatchId, setCsvBatchId] = useState("");
  const [busyStayId, setBusyStayId] = useState<string | null>(null);

  const [propertyId, setPropertyId] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [emergencyName, setEmergencyName] = useState("");
  const [emergencyPhone, setEmergencyPhone] = useState("");
  const [kycStatus, setKycStatus] = useState<"PENDING" | "VERIFIED">("VERIFIED");
  const [agreementSigned] = useState(true);
  const [createPortalLogin, setCreatePortalLogin] = useState(true);
  const [selectedBedId, setSelectedBedId] = useState("");
  const [onboardDocType, setOnboardDocType] = useState<DocItem["docType"]>("AADHAAR");
  const [onboardDocFile, setOnboardDocFile] = useState<File | null>(null);

  const [csvText, setCsvText] = useState(
    "fullName,phone,email,emergencyContactName,emergencyContactPhone,openingBalanceRupees\nRohan Verma,9811122233,rohan@student.in,Suresh Verma,9811122200,0\nAnanya Iyer,9822233344,ananya@student.in,Meera Iyer,9822233300,1500"
  );
  const [dryRunResult, setDryRunResult] = useState<{
    summary: { totalRows: number; readyToImport: number; duplicatesSkipped: number; invalidCount: number };
    invalidRows: { line: number; reason: string }[];
  } | null>(null);

  const [modalBedId, setModalBedId] = useState("");
  const [transferReason, setTransferReason] = useState("Room upgrade request");

  const loadAll = useCallback(async () => {
    try {
      const [resRes, propRes] = await Promise.all([
        fetch("/api/residents"),
        fetch("/api/properties"),
      ]);
      if (resRes.ok) {
        const d = await resRes.json();
        setResidents(d.residents);
      }
      if (propRes.ok) {
        const p = await propRes.json();
        setProperties(p.properties);
        if (p.properties.length > 0 && !propertyId) {
          setPropertyId(p.properties[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [propertyId]);

  const loadVacantBeds = useCallback(async (propId: string) => {
    if (!propId) return;
    const res = await fetch(`/api/properties/${propId}/rooms`);
    if (res.ok) {
      const d = await res.json();
      const beds: VacantBed[] = [];
      for (const room of d.rooms) {
        for (const bed of room.beds) {
          if (bed.status === "VACANT") {
            beds.push({
              id: bed.id,
              bedCode: bed.bedCode,
              roomNumber: room.roomNumber,
              monthlyRentPaise: bed.monthlyRentPaise,
            });
          }
        }
      }
      setVacantBeds(beds);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!propertyId) return;
    let active = true;
    (async () => {
      const res = await fetch(`/api/properties/${propertyId}/rooms`);
      if (active && res.ok) {
        const d = await res.json();
        const beds: VacantBed[] = [];
        for (const room of d.rooms) {
          for (const bed of room.beds) {
            if (bed.status === "VACANT") {
              beds.push({
                id: bed.id,
                bedCode: bed.bedCode,
                roomNumber: room.roomNumber,
                monthlyRentPaise: bed.monthlyRentPaise,
              });
            }
          }
        }
        setVacantBeds(beds);
      }
    })();
    return () => {
      active = false;
    };
  }, [propertyId]);

  async function handleOnboard(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    const parsed = validateWithZod(residentOnboardFormSchema, {
      propertyId,
      fullName,
      phone,
      email,
      emergencyContactName: emergencyName,
      emergencyContactPhone: emergencyPhone,
      kycStatus,
      createPortalLogin,
      bedId: selectedBedId,
    });
    if (!parsed.success) {
      setOnboardErrors(parsed.fieldErrors);
      return;
    }
    setOnboardErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/residents", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId: parsed.data.propertyId,
          fullName: parsed.data.fullName,
          phone: parsed.data.phone,
          email: parsed.data.email || undefined,
          emergencyContactName: parsed.data.emergencyContactName,
          emergencyContactPhone: parsed.data.emergencyContactPhone,
          kycStatus: parsed.data.kycStatus,
          agreementSigned,
          createPortalLogin: Boolean(parsed.data.createPortalLogin && parsed.data.email),
          bedId: parsed.data.bedId || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to onboard resident");
        return;
      }
      if (onboardDocFile && data.resident?.id) {
        const dataUrl = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result));
          reader.onerror = () => reject(new Error("File read failed"));
          reader.readAsDataURL(onboardDocFile);
        });
        await fetch(`/api/residents/${data.resident.id}/documents`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            docType: onboardDocType,
            fileName: onboardDocFile.name,
            mimeType: onboardDocFile.type || "application/octet-stream",
            fileSizeBytes: onboardDocFile.size,
            contentBase64: dataUrl,
          }),
        });
      }
      setShowOnboard(false);
      setFullName("");
      setPhone("");
      setEmail("");
      setEmergencyName("");
      setEmergencyPhone("");
      setSelectedBedId("");
      setOnboardDocFile(null);
      setSuccessMsg("Resident onboarded successfully.");
      await loadAll();
      if (propertyId) await loadVacantBeds(propertyId);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCsvPreview() {
    setError("");
    setSubmitting(true);
    const batchKey =
      csvBatchId ||
      (typeof crypto !== "undefined" && crypto.randomUUID
        ? crypto.randomUUID()
        : `BATCH-${Date.now()}`);
    setCsvBatchId(batchKey);
    try {
      const res = await fetch("/api/residents/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId, dryRun: true, csvText, batchId: batchKey }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "CSV validation failed");
        return;
      }
      setDryRunResult(data);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCsvCommit() {
    setError("");
    setSubmitting(true);
    try {
      const res = await fetch("/api/residents/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ propertyId, dryRun: false, csvText, batchId: csvBatchId || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "CSV import failed");
        return;
      }
      setShowImport(false);
      setDryRunResult(null);
      setCsvBatchId("");
      setSuccessMsg(
        data.duplicateBatch
          ? "Batch already imported — duplicate import prevented."
          : `Imported ${data.importedCount} resident(s) (${data.duplicatesSkipped} duplicates skipped).`
      );
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleAllocate(e: React.FormEvent) {
    e.preventDefault();
    if (!allocateTarget) return;
    setError("");
    const parsed = validateWithZod(allocateBedFormSchema, { bedId: modalBedId });
    if (!parsed.success) {
      setModalErrors(parsed.fieldErrors);
      return;
    }
    setModalErrors({});
    setSubmitting(true);
    try {
      const endpoint = allocateMode === "RESERVE" ? "/api/stays/reserve" : "/api/stays/allocate";
      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ residentId: allocateTarget.id, bedId: parsed.data.bedId }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Bed allocation failed");
        return;
      }
      setAllocateTarget(null);
      setModalBedId("");
      setSuccessMsg(
        allocateMode === "RESERVE"
          ? "Bed reserved for 48 hours (awaiting explicit check-in)."
          : "Bed allocated and resident checked in."
      );
      await loadAll();
      if (propertyId) await loadVacantBeds(propertyId);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCheckInReservation(stayId: string) {
    setBusyStayId(`ci:${stayId}`);
    setError("");
    try {
      const res = await fetch(`/api/stays/${stayId}/check-in`, { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Check-in failed");
        return;
      }
      setSuccessMsg("Reservation checked in! Bed is now Occupied.");
      await loadAll();
    } finally {
      setBusyStayId(null);
    }
  }

  async function handleRecordNotice(stayId: string) {
    setBusyStayId(`notice:${stayId}`);
    setError("");
    try {
      const res = await fetch(`/api/stays/${stayId}/notice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to record notice");
        return;
      }
      setSuccessMsg("Notice period started for resident.");
      await loadAll();
    } finally {
      setBusyStayId(null);
    }
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!transferTarget || !transferTarget.stays[0]) return;
    setError("");
    const parsed = validateWithZod(transferBedFormSchema, {
      targetBedId: modalBedId,
      reason: transferReason,
    });
    if (!parsed.success) {
      setModalErrors(parsed.fieldErrors);
      return;
    }
    setModalErrors({});
    setSubmitting(true);
    try {
      const res = await fetch(`/api/stays/${transferTarget.stays[0].id}/transfer`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Bed transfer failed");
        return;
      }
      setTransferTarget(null);
      setModalBedId("");
      setSuccessMsg("Resident transferred to new bed. Previous bed marked for cleaning.");
      await loadAll();
      if (propertyId) await loadVacantBeds(propertyId);
    } finally {
      setSubmitting(false);
    }
  }

  async function loadResidentDocs(residentId: string) {
    const res = await fetch(`/api/residents/${residentId}/documents`);
    if (res.ok) {
      setDocs((await res.json()).documents);
    }
  }

  async function handleDocumentUpload(e: React.ChangeEvent<HTMLInputElement>) {
    if (!editTarget || !e.target.files?.[0]) return;
    const file = e.target.files[0];
    if (file.size > 2 * 1024 * 1024) {
      setError("Document must be 2MB or smaller.");
      return;
    }
    setUploadingDoc(true);
    setError("");
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error("File read failed"));
        reader.readAsDataURL(file);
      });
      const res = await fetch(`/api/residents/${editTarget.id}/documents`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docType,
          fileName: file.name,
          mimeType: file.type || "application/octet-stream",
          fileSizeBytes: file.size,
          contentBase64: dataUrl,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Document upload failed");
        return;
      }
      await loadResidentDocs(editTarget.id);
      await loadAll();
      if (docType === "AGREEMENT") setEditAgreementSigned(true);
    } finally {
      setUploadingDoc(false);
      e.target.value = "";
    }
  }

  async function handleDeleteDoc(docId: string) {
    if (!editTarget) return;
    const res = await fetch(`/api/residents/${editTarget.id}/documents?docId=${docId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      await loadResidentDocs(editTarget.id);
      await loadAll();
    }
  }

  async function handleDownloadDoc(residentId: string, doc: DocItem) {
    let href = doc.contentBase64;
    if (!href) {
      const res = await fetch(`/api/residents/${residentId}/documents?docId=${doc.id}`);
      if (!res.ok) return;
      const data = await res.json();
      href = data.document?.contentBase64;
    }
    if (!href) return;
    const a = document.createElement("a");
    a.href = href;
    a.download = doc.fileName;
    a.click();
  }

  function openEditModal(r: ResidentItem) {
    setEditTarget(r);
    setEditFullName(r.fullName);
    setEditPhone(r.phone);
    setEditEmail(r.email ?? "");
    setEditEmergencyName(r.emergencyContactName);
    setEditEmergencyPhone(r.emergencyContactPhone);
    setEditKycStatus(r.kycStatus);
    setEditAgreementSigned(r.agreementSigned);
    setEditErrors({});
    setDocs(r.documents ?? []);
    setError("");
  }

  async function handleEditResident(e: React.FormEvent) {
    e.preventDefault();
    if (!editTarget) return;
    setError("");
    const parsed = validateWithZod(residentEditFormSchema, {
      fullName: editFullName,
      phone: editPhone,
      email: editEmail,
      emergencyContactName: editEmergencyName,
      emergencyContactPhone: editEmergencyPhone,
      kycStatus: editKycStatus,
      agreementSigned: editAgreementSigned,
    });
    if (!parsed.success) {
      setEditErrors(parsed.fieldErrors);
      return;
    }
    setEditErrors({});
    setSubmitting(true);
    try {
      const res = await fetch(`/api/residents/${editTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to update resident");
        return;
      }
      setEditTarget(null);
      setSuccessMsg("Resident profile & KYC updated.");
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
            Residents & Stay Allocations
          </h1>
          <p className="text-sm text-zinc-500">
            Onboard residents, run atomic bed allocations/transfers, and import spreadsheets via CSV.
          </p>
        </div>
        <div className="flex gap-2 shrink-0">
          <button
            onClick={() => {
              setShowImport(!showImport);
              setShowOnboard(false);
            }}
            className="px-3.5 py-2 bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-800 text-sm font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-2xs"
          >
            <Upload className="w-4 h-4 text-zinc-500 shrink-0" />
            CSV Import
          </button>
          <button
            onClick={() => {
              setShowOnboard(!showOnboard);
              setShowImport(false);
              setOnboardErrors({});
            }}
            className="px-3.5 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 shadow-2xs"
          >
            <UserPlus className="w-4 h-4 shrink-0" />
            Onboard Resident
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
          <CheckCircle2 className="w-4 h-4" /> {successMsg}
        </div>
      )}

      <Modal
        open={showOnboard}
        onClose={() => setShowOnboard(false)}
        title="New Resident Onboarding"
        description="Register a resident, verify KYC, and optionally assign a vacant bed."
        maxWidthClass="max-w-2xl"
      >
        <form noValidate onSubmit={handleOnboard} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
            <FormField label="Property" required error={onboardErrors.propertyId}>
              <select
                value={propertyId}
                onChange={(e) => setPropertyId(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(onboardErrors.propertyId)}`}
              >
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Full Name" required error={onboardErrors.fullName}>
              <input
                placeholder="Resident full name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(onboardErrors.fullName)}`}
              />
            </FormField>
            <FormField label="Phone" required error={onboardErrors.phone}>
              <input
                placeholder="e.g. 9876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(onboardErrors.phone)}`}
              />
            </FormField>
            <FormField label="Email" required={createPortalLogin} error={onboardErrors.email}>
              <input
                type="email"
                placeholder="resident@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(onboardErrors.email)}`}
              />
            </FormField>
            <FormField label="Emergency Contact Name" required error={onboardErrors.emergencyContactName}>
              <input
                placeholder="Guardian / Parent name"
                value={emergencyName}
                onChange={(e) => setEmergencyName(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(onboardErrors.emergencyContactName)}`}
              />
            </FormField>
            <FormField label="Emergency Contact Phone" required error={onboardErrors.emergencyContactPhone}>
              <input
                placeholder="Guardian phone"
                value={emergencyPhone}
                onChange={(e) => setEmergencyPhone(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(onboardErrors.emergencyContactPhone)}`}
              />
            </FormField>
            <FormField label="Bed Assignment">
              <select
                value={selectedBedId}
                onChange={(e) => setSelectedBedId(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
              >
                <option value="">Assign Bed Later (Prospect)</option>
                {vacantBeds.map((b) => (
                  <option key={b.id} value={b.id}>
                    Bed {b.bedCode} (Room {b.roomNumber})
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="KYC Status" required>
              <select
                value={kycStatus}
                onChange={(e) => setKycStatus(e.target.value as "PENDING" | "VERIFIED")}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
              >
                <option value="VERIFIED">KYC Verified</option>
                <option value="PENDING">KYC Pending</option>
              </select>
            </FormField>
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-zinc-50 border border-zinc-200/80 cursor-pointer">
            <input
              type="checkbox"
              checked={createPortalLogin}
              onChange={(e) => setCreatePortalLogin(e.target.checked)}
              className="w-4 h-4 rounded border-zinc-300 accent-zinc-950"
            />
            <span className="text-xs font-medium text-zinc-800">
              Create Resident Portal Login (initial password: <code className="font-mono">Password123!</code>)
            </span>
          </label>

          <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200/80 flex flex-wrap items-center justify-between gap-2">
            <div className="text-xs">
              <span className="font-semibold text-zinc-900 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-zinc-500" /> Attach KYC / Agreement Document
              </span>
              <span className="text-[11px] text-zinc-500 block mt-0.5">
                {onboardDocFile
                  ? `Selected: ${onboardDocFile.name}`
                  : "Optional — can also be uploaded or updated after onboarding (max 2MB)"}
              </span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                value={onboardDocType}
                onChange={(e) => setOnboardDocType(e.target.value as DocItem["docType"])}
                className="px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white text-zinc-800"
              >
                <option value="AADHAAR">Aadhaar</option>
                <option value="PAN">PAN</option>
                <option value="PASSPORT">Passport</option>
                <option value="AGREEMENT">Agreement</option>
                <option value="OTHER">Other</option>
              </select>
              <label className="inline-flex items-center justify-center whitespace-nowrap shrink-0 text-xs font-medium px-3 py-1.5 rounded-md bg-white border border-zinc-300 text-zinc-800 cursor-pointer hover:bg-zinc-100 transition">
                Choose File
                <input
                  type="file"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0] ?? null;
                    if (f && f.size > 2 * 1024 * 1024) {
                      setError("Document must be 2MB or smaller.");
                      e.target.value = "";
                      return;
                    }
                    setOnboardDocFile(f);
                  }}
                />
              </label>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowOnboard(false)}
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
              Save & Check In
            </LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal
        open={showImport}
        onClose={() => setShowImport(false)}
        title="Bulk CSV Migration"
        description="Preview and validate resident records before importing."
        maxWidthClass="max-w-2xl"
      >
        <div className="space-y-4">
          <FormField label="Target Property" required>
            <select
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
              className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </FormField>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 rounded-lg bg-zinc-50 border border-zinc-200/80">
            <label className="text-xs font-medium text-zinc-700 flex items-center gap-2 cursor-pointer">
              <span className="px-3 py-1.5 rounded-md bg-white border border-zinc-300 hover:bg-zinc-100 text-zinc-800">
                Choose .csv File
              </span>
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const text = await file.text();
                  setCsvText(text);
                  setDryRunResult(null);
                }}
              />
              <span className="text-zinc-500">or paste CSV below</span>
            </label>
            <button
              type="button"
              onClick={() => {
                const sample =
                  "fullName,phone,email,emergencyContactName,emergencyContactPhone,openingBalanceRupees\nRohan Verma,9811122233,rohan@student.in,Suresh Verma,9811122200,0\n";
                const blob = new Blob([sample], { type: "text/csv" });
                const url = URL.createObjectURL(blob);
                const a = document.createElement("a");
                a.href = url;
                a.download = "residents-template.csv";
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="text-xs font-medium text-zinc-700 hover:text-zinc-950 underline self-start sm:self-auto"
            >
              Download Sample CSV
            </button>
          </div>
          <FormField label="CSV Content" required>
            <textarea
              rows={6}
              value={csvText}
              onChange={(e) => {
                setCsvText(e.target.value);
                setDryRunResult(null);
              }}
              className="w-full p-3 border border-zinc-300 rounded-lg font-mono text-xs text-zinc-800"
            />
          </FormField>
          {dryRunResult && (
            <div className="p-3 bg-zinc-50 border border-zinc-200 rounded-lg text-xs text-zinc-700 space-y-1">
              <p className="font-semibold">
                Dry-Run Preview: {dryRunResult.summary.readyToImport} ready •{" "}
                {dryRunResult.summary.duplicatesSkipped} duplicate(s) skipped •{" "}
                {dryRunResult.summary.invalidCount} invalid
              </p>
              {dryRunResult.invalidRows.map((r) => (
                <p key={r.line} className="text-rose-600">
                  Line {r.line}: {r.reason}
                </p>
              ))}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowImport(false)}
              className="px-4 py-2 text-sm text-zinc-600 hover:text-zinc-900"
            >
              Cancel
            </button>
            <LoadingButton
              type="button"
              loading={submitting}
              loadingText="Validating..."
              onClick={handleCsvPreview}
              className="px-4 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg"
            >
              Run Dry-Run Preview
            </LoadingButton>
            {dryRunResult && dryRunResult.summary.readyToImport > 0 && (
              <LoadingButton
                type="button"
                loading={submitting}
                loadingText="Importing..."
                onClick={handleCsvCommit}
                className="px-4 py-2 bg-emerald-600 text-white text-sm font-medium rounded-lg"
              >
                Confirm & Import ({dryRunResult.summary.readyToImport})
              </LoadingButton>
            )}
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(viewTarget)}
        onClose={() => setViewTarget(null)}
        title={viewTarget ? viewTarget.fullName : "Resident Details"}
        description={viewTarget ? `${viewTarget.property.name} • ${viewTarget.status}` : undefined}
        maxWidthClass="max-w-lg"
      >
        {viewTarget && (
          <div className="space-y-4 text-sm">
            <div className="grid grid-cols-2 gap-3 bg-zinc-50 p-3.5 rounded-lg border border-zinc-200/70 text-xs">
              <div>
                <p className="text-zinc-500">Phone</p>
                <p className="font-medium text-zinc-900 mt-0.5">{viewTarget.phone}</p>
              </div>
              <div>
                <p className="text-zinc-500">Email</p>
                <p className="font-medium text-zinc-900 mt-0.5">{viewTarget.email || "—"}</p>
              </div>
              <div>
                <p className="text-zinc-500">KYC & Agreement</p>
                <p className="font-medium text-zinc-900 mt-0.5">
                  {viewTarget.kycStatus} • {viewTarget.agreementSigned ? "Agreement Signed" : "No Agreement"}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Stay / Bed</p>
                <p className="font-medium text-zinc-900 mt-0.5">
                  {viewTarget.stays[0]
                    ? `Bed ${viewTarget.stays[0].bed.bedCode} (${viewTarget.stays[0].status})`
                    : "No active bed"}
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Emergency Contact</p>
                <p className="font-medium text-zinc-900 mt-0.5">
                  {viewTarget.emergencyContactName} ({viewTarget.emergencyContactPhone})
                </p>
              </div>
              <div>
                <p className="text-zinc-500">Advance Credit</p>
                <p className="font-medium text-emerald-700 mt-0.5">
                  ₹{((viewTarget.creditBalancePaise ?? 0) / 100).toLocaleString("en-IN")}
                </p>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5">
                <FileText className="w-3.5 h-3.5 text-zinc-500" /> Uploaded Documents ({viewTarget.documents?.length ?? 0})
              </p>
              {!viewTarget.documents || viewTarget.documents.length === 0 ? (
                <p className="text-xs text-zinc-500">No documents uploaded yet.</p>
              ) : (
                <div className="space-y-1.5">
                  {viewTarget.documents.map((d) => (
                    <div key={d.id} className="flex items-center justify-between text-xs bg-zinc-50 px-3 py-2 rounded-lg border border-zinc-200/70">
                      <span className="truncate text-zinc-800">
                        <strong className="font-mono text-[10px] mr-1.5">{d.docType}</strong>
                        {d.fileName}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDownloadDoc(viewTarget.id, d)}
                        className="inline-flex items-center gap-1 text-zinc-700 hover:text-zinc-950 font-medium shrink-0"
                      >
                        <Download className="w-3.5 h-3.5" /> Download
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setViewTarget(null)}
                className="px-4 py-2 text-sm text-zinc-600 hover:text-zinc-900"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = viewTarget;
                  setViewTarget(null);
                  openEditModal(target);
                }}
                className="px-4 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg inline-flex items-center gap-1.5"
              >
                <Pencil className="w-3.5 h-3.5" /> Edit Resident
              </button>
            </div>
          </div>
        )}
      </Modal>

      <Modal
        open={Boolean(editTarget)}
        onClose={() => {
          setEditTarget(null);
          setEditErrors({});
        }}
        title={editTarget ? `Edit Resident — ${editTarget.fullName}` : "Edit Resident"}
        description="Update resident contact details, agreement status, or KYC verification."
        maxWidthClass="max-w-2xl"
      >
        <form noValidate onSubmit={handleEditResident} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
            <FormField label="Full Name" required error={editErrors.fullName}>
              <input
                value={editFullName}
                onChange={(e) => setEditFullName(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(editErrors.fullName)}`}
              />
            </FormField>
            <FormField label="Phone" required error={editErrors.phone}>
              <input
                value={editPhone}
                onChange={(e) => setEditPhone(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(editErrors.phone)}`}
              />
            </FormField>
            <FormField label="Email" error={editErrors.email}>
              <input
                type="email"
                value={editEmail}
                onChange={(e) => setEditEmail(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(editErrors.email)}`}
              />
            </FormField>
            <FormField label="KYC Status" required error={editErrors.kycStatus}>
              <select
                value={editKycStatus}
                onChange={(e) => setEditKycStatus(e.target.value as typeof editKycStatus)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(editErrors.kycStatus)}`}
              >
                <option value="PENDING">Pending</option>
                <option value="VERIFIED">Verified</option>
                <option value="REJECTED">Rejected</option>
              </select>
            </FormField>
            <FormField label="Emergency Contact Name" required error={editErrors.emergencyContactName}>
              <input
                value={editEmergencyName}
                onChange={(e) => setEditEmergencyName(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(editErrors.emergencyContactName)}`}
              />
            </FormField>
            <FormField label="Emergency Contact Phone" required error={editErrors.emergencyContactPhone}>
              <input
                value={editEmergencyPhone}
                onChange={(e) => setEditEmergencyPhone(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(editErrors.emergencyContactPhone)}`}
              />
            </FormField>
          </div>

          <label className="flex items-center gap-2.5 p-3 rounded-lg bg-zinc-50 border border-zinc-200/80 cursor-pointer">
            <input
              type="checkbox"
              checked={editAgreementSigned}
              onChange={(e) => setEditAgreementSigned(e.target.checked)}
              className="w-4 h-4 rounded border-zinc-300 accent-zinc-950"
            />
            <span className="text-xs font-medium text-zinc-800">
              Rental / Hostel Agreement Signed
            </span>
          </label>

          <div className="p-3 rounded-lg bg-zinc-50 border border-zinc-200/80 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-zinc-900 flex items-center gap-1.5 whitespace-nowrap">
                <FileText className="w-3.5 h-3.5 text-zinc-500 shrink-0" /> KYC Documents & Agreements
              </span>
              <div className="flex items-center gap-2 shrink-0">
                <select
                  value={docType}
                  onChange={(e) => setDocType(e.target.value as DocItem["docType"])}
                  className="px-2.5 py-1.5 text-xs border border-zinc-300 rounded-md bg-white text-zinc-800"
                >
                  <option value="AGREEMENT">Agreement</option>
                  <option value="AADHAAR">Aadhaar</option>
                  <option value="PAN">PAN</option>
                  <option value="PASSPORT">Passport</option>
                  <option value="OTHER">Other</option>
                </select>
                <label className="inline-flex items-center justify-center whitespace-nowrap shrink-0 text-xs font-medium px-3 py-1.5 rounded-md bg-zinc-950 text-white cursor-pointer hover:bg-zinc-800 transition">
                  {uploadingDoc ? "Uploading..." : "Upload File"}
                  <input type="file" className="hidden" disabled={uploadingDoc} onChange={handleDocumentUpload} />
                </label>
              </div>
            </div>
            {docs.length === 0 ? (
              <p className="text-[11px] text-zinc-500">No documents uploaded yet (max 2MB).</p>
            ) : (
              <div className="space-y-1.5">
                {docs.map((d) => (
                  <div key={d.id} className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded border border-zinc-200/70">
                    <span className="truncate text-zinc-800">
                      <strong className="font-mono text-[10px] mr-1.5">{d.docType}</strong>
                      {d.fileName}
                    </span>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => editTarget && handleDownloadDoc(editTarget.id, d)}
                        className="text-zinc-600 hover:text-zinc-950"
                        title="Download"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button type="button" onClick={() => handleDeleteDoc(d.id)} className="text-rose-600 hover:text-rose-800" title="Delete">
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setEditTarget(null);
                setEditErrors({});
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
              Save Changes
            </LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(allocateTarget || transferTarget)}
        onClose={() => {
          setAllocateTarget(null);
          setTransferTarget(null);
          setModalErrors({});
        }}
        title={
          allocateTarget
            ? `Allocate Bed — ${allocateTarget.fullName}`
            : `Transfer Bed — ${transferTarget?.fullName}`
        }
        description={
          transferTarget
            ? `Moving from Bed ${transferTarget.stays[0]?.bed.bedCode}. Previous bed will be marked Cleaning.`
            : "Atomically assigns a vacant bed to this resident."
        }
        maxWidthClass="max-w-md"
      >
        <form
          noValidate
          onSubmit={allocateTarget ? handleAllocate : handleTransfer}
          className="space-y-4"
        >
          <FormField
            label="Target Vacant Bed"
            required
            error={modalErrors.bedId || modalErrors.targetBedId}
          >
            <select
              value={modalBedId}
              onChange={(e) => setModalBedId(e.target.value)}
              className={`w-full px-3 py-2 bg-white border rounded-lg text-sm text-zinc-900 ${inputTone(
                modalErrors.bedId || modalErrors.targetBedId
              )}`}
            >
              <option value="">Select Vacant Bed...</option>
              {vacantBeds.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bedCode} (Room {b.roomNumber})
                </option>
              ))}
            </select>
          </FormField>
          {allocateTarget && (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setAllocateMode("ALLOCATE")}
                className={`px-3 py-2 text-xs font-medium rounded-lg border ${allocateMode === "ALLOCATE"
                  ? "bg-zinc-950 text-white border-zinc-950"
                  : "bg-white text-zinc-700 border-zinc-200"
                  }`}
              >
                Check In Now
              </button>
              <button
                type="button"
                onClick={() => setAllocateMode("RESERVE")}
                className={`px-3 py-2 text-xs font-medium rounded-lg border ${allocateMode === "RESERVE"
                  ? "bg-zinc-950 text-white border-zinc-950"
                  : "bg-white text-zinc-700 border-zinc-200"
                  }`}
              >
                Reserve (48h Hold)
              </button>
            </div>
          )}
          {transferTarget && (
            <FormField label="Transfer Reason" required error={modalErrors.reason}>
              <input
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                className={`w-full px-3 py-2 bg-white border rounded-lg text-sm text-zinc-900 ${inputTone(
                  modalErrors.reason
                )}`}
              />
            </FormField>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => {
                setAllocateTarget(null);
                setTransferTarget(null);
                setModalErrors({});
              }}
              className="px-4 py-2 text-sm text-zinc-600 hover:text-zinc-900"
            >
              Cancel
            </button>
            <LoadingButton
              type="submit"
              loading={submitting}
              loadingText="Confirming..."
              className="px-4 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg"
            >
              Confirm
            </LoadingButton>
          </div>
        </form>
      </Modal>

      {loading ? (
        <TableSkeleton rows={5} cols={5} />
      ) : (
        <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
          <table className="w-full text-sm text-left">
            <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider border-b border-zinc-200/80">
              <tr>
                <th className="px-4 py-3">Resident</th>
                <th className="px-4 py-3">Property / Bed</th>
                <th className="px-4 py-3">KYC</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {residents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-zinc-500">
                    No residents yet. Click &ldquo;Onboard Resident&rdquo; or import via CSV.
                  </td>
                </tr>
              ) : (
                residents.map((r) => {
                  const activeStay = r.stays[0];
                  return (
                    <tr key={r.id} className="hover:bg-zinc-50/70 transition-colors">
                      <td className="px-4 py-3.5">
                        <p className="font-medium text-zinc-900">{r.fullName}</p>
                        <p className="text-xs text-zinc-500">
                          {r.phone} {r.email ? `• ${r.email}` : ""}
                        </p>
                      </td>
                      <td className="px-4 py-3.5">
                        <p className="text-zinc-800">{r.property.name}</p>
                        {activeStay ? (
                          <p className="text-xs font-medium text-zinc-900">
                            Bed {activeStay.bed.bedCode} (Room {activeStay.bed.room.roomNumber})
                          </p>
                        ) : (
                          <p className="text-xs text-zinc-400">No active bed</p>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <span
                          className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${r.kycStatus === "VERIFIED"
                            ? "bg-emerald-50 text-emerald-700"
                            : r.kycStatus === "REJECTED"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-700"
                            }`}
                        >
                          {r.kycStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        {activeStay?.status === "RESERVED" ? (
                          <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800">
                            RESERVED
                          </span>
                        ) : (
                          <span className="text-xs font-medium text-zinc-700">{r.status}</span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          <button
                            onClick={() => setViewTarget(r)}
                            className="inline-flex items-center gap-1 h-7 text-xs px-2.5 rounded-md border border-zinc-200 text-zinc-700 hover:bg-zinc-100 font-medium"
                          >
                            <Eye className="w-3 h-3" /> View
                          </button>
                          <button
                            onClick={() => openEditModal(r)}
                            className="inline-flex items-center gap-1 h-7 text-xs px-2.5 rounded-md border border-zinc-200 text-zinc-700 hover:bg-zinc-100 font-medium"
                          >
                            <Pencil className="w-3 h-3" /> Edit
                          </button>
                          {!activeStay && r.status !== "CHECKED_OUT" && (
                            <button
                              onClick={() => {
                                setAllocateTarget(r);
                                setTransferTarget(null);
                                setModalErrors({});
                                loadVacantBeds(r.property.id);
                              }}
                              className="inline-flex items-center gap-1 h-7 text-xs px-2.5 rounded-md bg-zinc-950 text-white hover:bg-zinc-800 font-medium"
                            >
                              <BedDouble className="w-3.5 h-3.5" /> Allocate
                            </button>
                          )}
                          {activeStay && (
                            <>
                              {activeStay.status === "RESERVED" ? (
                                <LoadingButton
                                  loading={busyStayId === `ci:${activeStay.id}`}
                                  onClick={() => handleCheckInReservation(activeStay.id)}
                                  className="inline-flex items-center gap-1 h-7 text-xs px-2.5 rounded-md bg-emerald-700 text-white hover:bg-emerald-800 font-medium"
                                >
                                  Check In
                                </LoadingButton>
                              ) : (
                                <>
                                  <button
                                    onClick={() => {
                                      setTransferTarget(r);
                                      setAllocateTarget(null);
                                      setModalErrors({});
                                      loadVacantBeds(r.property.id);
                                    }}
                                    className="inline-flex items-center gap-1 h-7 text-xs px-2.5 rounded-md border border-zinc-200 text-zinc-700 hover:bg-zinc-100 font-medium"
                                  >
                                    <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer
                                  </button>
                                  {r.status === "ACTIVE" && (
                                    <LoadingButton
                                      loading={busyStayId === `notice:${activeStay.id}`}
                                      onClick={() => handleRecordNotice(activeStay.id)}
                                      className="inline-flex items-center gap-1 h-7 text-xs px-2.5 rounded-md border border-amber-200 text-amber-800 hover:bg-amber-50 font-medium"
                                    >
                                      Notice
                                    </LoadingButton>
                                  )}
                                  <Link
                                    href={`/billing?residentId=${r.id}`}
                                    className="inline-flex items-center gap-1 h-7 text-xs px-2.5 rounded-md border border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-medium"
                                  >
                                    Ledger & Checkout
                                  </Link>
                                </>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
