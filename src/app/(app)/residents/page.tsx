"use client";

import React, { useEffect, useState, useCallback } from "react";
import Link from "next/link";
import { TableSkeleton } from "@/components/Skeleton";
import { UserPlus, Upload, ArrowRightLeft, BedDouble, CheckCircle2 } from "lucide-react";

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
  kycStatus: string;
  agreementSigned: boolean;
  status: string;
  property: { id: string; name: string };
  stays: {
    id: string;
    bed: { id: string; bedCode: string; room: { roomNumber: string } };
  }[];
}

export default function ResidentsPage() {
  const [residents, setResidents] = useState<ResidentItem[]>([]);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [vacantBeds, setVacantBeds] = useState<VacantBed[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [showOnboard, setShowOnboard] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [allocateTarget, setAllocateTarget] = useState<ResidentItem | null>(null);
  const [transferTarget, setTransferTarget] = useState<ResidentItem | null>(null);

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
    if (propertyId) loadVacantBeds(propertyId);
  }, [propertyId, loadVacantBeds]);

  async function handleOnboard(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    const res = await fetch("/api/residents", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        propertyId,
        fullName,
        phone,
        email: email || undefined,
        emergencyContactName: emergencyName,
        emergencyContactPhone: emergencyPhone,
        kycStatus,
        agreementSigned,
        createPortalLogin: Boolean(createPortalLogin && email),
        bedId: selectedBedId || undefined,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to onboard resident");
      return;
    }
    setShowOnboard(false);
    setFullName("");
    setPhone("");
    setEmail("");
    setEmergencyName("");
    setEmergencyPhone("");
    setSelectedBedId("");
    setSuccessMsg("Resident onboarded successfully.");
    await loadAll();
    if (propertyId) await loadVacantBeds(propertyId);
  }

  async function handleCsvPreview() {
    setError("");
    const res = await fetch("/api/residents/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, dryRun: true, csvText }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "CSV validation failed");
      return;
    }
    setDryRunResult(data);
  }

  async function handleCsvCommit() {
    setError("");
    const res = await fetch("/api/residents/import", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, dryRun: false, csvText }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "CSV import failed");
      return;
    }
    setShowImport(false);
    setDryRunResult(null);
    setSuccessMsg(`Imported ${data.importedCount} resident(s) (${data.duplicatesSkipped} duplicates skipped).`);
    await loadAll();
  }

  async function handleAllocate(e: React.FormEvent) {
    e.preventDefault();
    if (!allocateTarget) return;
    setError("");
    const res = await fetch("/api/stays/allocate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ residentId: allocateTarget.id, bedId: modalBedId }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Bed allocation failed");
      return;
    }
    setAllocateTarget(null);
    setModalBedId("");
    setSuccessMsg("Bed allocated atomically.");
    await loadAll();
    if (propertyId) await loadVacantBeds(propertyId);
  }

  async function handleTransfer(e: React.FormEvent) {
    e.preventDefault();
    if (!transferTarget || !transferTarget.stays[0]) return;
    setError("");
    const res = await fetch(`/api/stays/${transferTarget.stays[0].id}/transfer`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ targetBedId: modalBedId, reason: transferReason }),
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
        <div className="flex gap-2">
          <button
            onClick={() => {
              setShowImport(!showImport);
              setShowOnboard(false);
            }}
            className="px-3.5 py-2 bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-800 text-sm font-medium rounded-lg flex items-center gap-1.5 shadow-2xs"
          >
            <Upload className="w-4 h-4 text-zinc-500" />
            CSV Import
          </button>
          <button
            onClick={() => {
              setShowOnboard(!showOnboard);
              setShowImport(false);
            }}
            className="px-3.5 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg flex items-center gap-1.5 shadow-2xs"
          >
            <UserPlus className="w-4 h-4" />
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

      {showOnboard && (
        <form
          onSubmit={handleOnboard}
          className="mb-6 bg-white p-5 rounded-xl border border-zinc-200 shadow-xs space-y-4"
        >
          <h2 className="font-semibold text-sm text-zinc-950">New Resident Onboarding</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <select
              required
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
              className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input
              required
              placeholder="Full Name"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            />
            <input
              required
              placeholder="Phone (e.g. 9876543210)"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            />
            <input
              type="email"
              placeholder="Email (required for portal login)"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            />
            <input
              required
              placeholder="Emergency Contact Name"
              value={emergencyName}
              onChange={(e) => setEmergencyName(e.target.value)}
              className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            />
            <input
              required
              placeholder="Emergency Contact Phone"
              value={emergencyPhone}
              onChange={(e) => setEmergencyPhone(e.target.value)}
              className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            />
            <select
              value={selectedBedId}
              onChange={(e) => setSelectedBedId(e.target.value)}
              className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            >
              <option value="">Assign Bed Later (Prospect)</option>
              {vacantBeds.map((b) => (
                <option key={b.id} value={b.id}>
                  Bed {b.bedCode} (Room {b.roomNumber})
                </option>
              ))}
            </select>
            <select
              value={kycStatus}
              onChange={(e) => setKycStatus(e.target.value as "PENDING" | "VERIFIED")}
              className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            >
              <option value="VERIFIED">KYC Verified</option>
              <option value="PENDING">KYC Pending</option>
            </select>
            <label className="flex items-center gap-2 text-xs text-zinc-700 px-2">
              <input
                type="checkbox"
                checked={createPortalLogin}
                onChange={(e) => setCreatePortalLogin(e.target.checked)}
              />
              Create Resident Portal Login (Password123!)
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowOnboard(false)}
              className="px-4 py-2 text-sm text-zinc-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg"
            >
              Save & Check In
            </button>
          </div>
        </form>
      )}

      {showImport && (
        <div className="mb-6 bg-white p-5 rounded-xl border border-zinc-200 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-semibold text-sm text-zinc-950">Bulk CSV Migration (Dry-Run Supported)</h2>
            <select
              value={propertyId}
              onChange={(e) => setPropertyId(e.target.value)}
              className="px-3 py-1.5 border border-zinc-300 rounded-lg text-xs text-zinc-900"
            >
              {properties.map((p) => (
                <option key={p.id} value={p.id}>
                  Target: {p.name}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={5}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full p-3 border border-zinc-300 rounded-lg font-mono text-xs text-zinc-800"
          />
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
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleCsvPreview}
              className="px-4 py-2 bg-zinc-950 text-white text-xs font-medium rounded-lg"
            >
              Run Dry-Run Preview
            </button>
            {dryRunResult && dryRunResult.summary.readyToImport > 0 && (
              <button
                type="button"
                onClick={handleCsvCommit}
                className="px-4 py-2 bg-emerald-600 text-white text-xs font-medium rounded-lg"
              >
                Confirm & Import ({dryRunResult.summary.readyToImport})
              </button>
            )}
          </div>
        </div>
      )}

      {(allocateTarget || transferTarget) && (
        <form
          onSubmit={allocateTarget ? handleAllocate : handleTransfer}
          className="mb-6 bg-zinc-100 p-4 rounded-xl border border-zinc-300 flex flex-col sm:flex-row items-end gap-3"
        >
          <div className="flex-1 w-full">
            <label className="block text-xs font-semibold text-zinc-900 mb-1">
              {allocateTarget
                ? `Allocate Bed for ${allocateTarget.fullName}`
                : `Transfer ${transferTarget?.fullName} from ${transferTarget?.stays[0]?.bed.bedCode}`}
            </label>
            <select
              required
              value={modalBedId}
              onChange={(e) => setModalBedId(e.target.value)}
              className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-lg text-sm text-zinc-900"
            >
              <option value="">Select Vacant Bed...</option>
              {vacantBeds.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.bedCode} (Room {b.roomNumber})
                </option>
              ))}
            </select>
          </div>
          {transferTarget && (
            <div className="flex-1 w-full">
              <label className="block text-xs font-semibold text-zinc-900 mb-1">
                Transfer Reason
              </label>
              <input
                required
                value={transferReason}
                onChange={(e) => setTransferReason(e.target.value)}
                className="w-full px-3 py-2 bg-white border border-zinc-300 rounded-lg text-sm text-zinc-900"
              />
            </div>
          )}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setAllocateTarget(null);
                setTransferTarget(null);
              }}
              className="px-3 py-2 text-xs text-zinc-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 bg-zinc-950 text-white text-xs font-medium rounded-lg"
            >
              Confirm
            </button>
          </div>
        </form>
      )}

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
                          className={`text-[11px] px-2 py-0.5 rounded-full font-medium ${
                            r.kycStatus === "VERIFIED"
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-amber-50 text-amber-700"
                          }`}
                        >
                          {r.kycStatus}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="text-xs font-medium text-zinc-700">{r.status}</span>
                      </td>
                      <td className="px-4 py-3.5 text-right space-x-2 whitespace-nowrap">
                        {!activeStay && r.status !== "CHECKED_OUT" && (
                          <button
                            onClick={() => {
                              setAllocateTarget(r);
                              setTransferTarget(null);
                              loadVacantBeds(r.property.id);
                            }}
                            className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-zinc-950 text-white hover:bg-zinc-800 font-medium"
                          >
                            <BedDouble className="w-3.5 h-3.5" /> Allocate
                          </button>
                        )}
                        {activeStay && (
                          <>
                            <button
                              onClick={() => {
                                setTransferTarget(r);
                                setAllocateTarget(null);
                                loadVacantBeds(r.property.id);
                              }}
                              className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-zinc-200 text-zinc-700 hover:bg-zinc-100 font-medium"
                            >
                              <ArrowRightLeft className="w-3.5 h-3.5" /> Transfer
                            </button>
                            <Link
                              href={`/billing?residentId=${r.id}`}
                              className="inline-flex items-center gap-1 text-xs px-2.5 py-1 rounded-md border border-emerald-200 text-emerald-700 hover:bg-emerald-50 font-medium"
                            >
                              Ledger & Checkout
                            </Link>
                          </>
                        )}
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
