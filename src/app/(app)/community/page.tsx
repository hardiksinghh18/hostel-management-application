"use client";

import React, { useEffect, useState, useCallback } from "react";
import { TableSkeleton } from "@/components/Skeleton";
import { Modal } from "@/components/Modal";
import { FormField } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { useCurrentUser } from "@/components/AppShell";
import { CalendarClock, MessageSquareHeart, Users, Plus, CheckCircle2 } from "lucide-react";

export default function CommunityPage() {
  const currentUser = useCurrentUser();
  const role = currentUser?.role ?? "";
  const canAddAmenity = role === "OWNER" || role === "ADMIN";
  const canListResidents = role === "OWNER" || role === "ADMIN" || role === "ACCOUNTANT" || role === "WARDEN";
  const canViewPreferences = role === "OWNER" || role === "ADMIN" || role === "WARDEN";
  const [tab, setTab] = useState<"amenities" | "feedback" | "roommates">("amenities");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [properties, setProperties] = useState<{ id: string; name: string }[]>([]);
  const [propertyId, setPropertyId] = useState("");
  const [residents, setResidents] = useState<{ id: string; fullName: string }[]>([]);

  const [amenities, setAmenities] = useState<{ id: string; name: string; category: string; openHour: number; closeHour: number }[]>([]);
  const [bookings, setBookings] = useState<{ id: string; bookingDate: string; startHour: number; endHour: number; amenity: { name: string }; resident: { fullName: string } }[]>([]);
  const [feedbacks, setFeedbacks] = useState<{ id: string; category: string; rating: number; comment: string | null; resident: { fullName: string } }[]>([]);
  const [peers, setPeers] = useState<{ id: string; sleepSchedule: string; studyEnvironment: string; cleanliness: string; resident: { fullName: string } }[]>([]);

  const [showAmenityModal, setShowAmenityModal] = useState(false);
  const [showBookModal, setShowBookModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Forms
  const [amName, setAmName] = useState("");
  const [amCategory, setAmCategory] = useState<"STUDY_ROOM" | "LAUNDRY" | "GYM" | "COMMON_AREA">("STUDY_ROOM");

  const [bAmenityId, setBAmenityId] = useState("");
  const [bResidentId, setBResidentId] = useState("");
  const [bDate, setBDate] = useState(new Date().toISOString().slice(0, 10));
  const [bStart, setBStart] = useState(18);
  const [bEnd, setBEnd] = useState(19);

  const loadAll = useCallback(async () => {
    try {
      const [pRes, rRes, aRes, fRes, prRes] = await Promise.all([
        canAddAmenity ? fetch("/api/properties") : Promise.resolve(null),
        canListResidents ? fetch("/api/residents?status=ACTIVE") : Promise.resolve(null),
        fetch("/api/amenities"),
        fetch("/api/feedback"),
        canViewPreferences ? fetch("/api/preferences") : Promise.resolve(null),
      ]);
      if (pRes?.ok) {
        const p = await pRes.json();
        setProperties(p.properties);
        if (p.properties.length > 0 && !propertyId) setPropertyId(p.properties[0].id);
      }
      if (rRes?.ok) {
        const r = await rRes.json();
        setResidents(r.residents);
        if (r.residents.length > 0 && !bResidentId) setBResidentId(r.residents[0].id);
      }
      if (aRes.ok) {
        const a = await aRes.json();
        setAmenities(a.amenities);
        setBookings(a.bookings);
        if (a.amenities.length > 0 && !bAmenityId) setBAmenityId(a.amenities[0].id);
      }
      if (fRes.ok) setFeedbacks((await fRes.json()).feedbacks);
      if (prRes?.ok) setPeers((await prRes.json()).peers);
    } finally {
      setLoading(false);
    }
  }, [propertyId, bResidentId, bAmenityId, canAddAmenity, canListResidents, canViewPreferences]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function submitAmenity(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/amenities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "AMENITY",
          propertyId,
          name: amName,
          category: amCategory,
        }),
      });
      if (!res.ok) {
        setError((await res.json()).error || "Failed");
        return;
      }
      setShowAmenityModal(false);
      setAmName("");
      setSuccessMsg("Amenity added.");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitBooking(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/amenities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "BOOKING",
          amenityId: bAmenityId,
          residentId: bResidentId || undefined,
          bookingDate: bDate,
          startHour: Number(bStart),
          endHour: Number(bEnd),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Booking conflict");
        return;
      }
      setShowBookModal(false);
      setSuccessMsg("Amenity slot reserved.");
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
            Amenities & Community
          </h1>
          <p className="text-sm text-zinc-500">
            Conflict-free shared facility reservations, resident pulse feedback, and opt-in lifestyle matching.
          </p>
        </div>
        <div className="flex gap-2">
          {canAddAmenity && (
            <button onClick={() => setShowAmenityModal(true)} className="px-3.5 py-2 bg-white border border-zinc-200 text-zinc-800 text-sm font-medium rounded-lg flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Add Amenity
            </button>
          )}
          <button onClick={() => setShowBookModal(true)} className="px-3.5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg flex items-center gap-1.5">
            <CalendarClock className="w-4 h-4" /> Book Slot
          </button>
        </div>
      </div>

      {error && <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}
      {successMsg && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {successMsg}
        </div>
      )}

      <div className="flex gap-2 border-b border-zinc-200 mb-5 overflow-x-auto">
        {[
          { id: "amenities", label: "Amenity Reservations", icon: CalendarClock, visible: true },
          { id: "feedback", label: "Resident Pulse Feedback", icon: MessageSquareHeart, visible: true },
          { id: "roommates", label: "Opt-In Roommate Preferences", icon: Users, visible: canViewPreferences },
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

      <Modal open={showAmenityModal} onClose={() => setShowAmenityModal(false)} title="Add Shared Amenity" maxWidthClass="max-w-md">
        <form onSubmit={submitAmenity} className="space-y-4">
          <FormField label="Amenity Name" required>
            <input required placeholder="e.g. Quiet Study Room 1" value={amName} onChange={(e) => setAmName(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <FormField label="Category" required>
            <select value={amCategory} onChange={(e) => setAmCategory(e.target.value as typeof amCategory)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              <option value="STUDY_ROOM">Study Room</option>
              <option value="LAUNDRY">Laundry</option>
              <option value="GYM">Gym</option>
              <option value="COMMON_AREA">Common Area</option>
            </select>
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAmenityModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Save Amenity</LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showBookModal} onClose={() => setShowBookModal(false)} title="Reserve Amenity Slot" maxWidthClass="max-w-md">
        <form onSubmit={submitBooking} className="space-y-4">
          <FormField label="Amenity" required>
            <select value={bAmenityId} onChange={(e) => setBAmenityId(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              {amenities.map((a) => <option key={a.id} value={a.id}>{a.name} ({a.openHour}:00–{a.closeHour}:00)</option>)}
            </select>
          </FormField>
          {residents.length > 0 && (
            <FormField label="Resident">
              <select value={bResidentId} onChange={(e) => setBResidentId(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
                {residents.map((r) => <option key={r.id} value={r.id}>{r.fullName}</option>)}
              </select>
            </FormField>
          )}
          <div className="grid grid-cols-3 gap-2">
            <FormField label="Date" required>
              <input type="date" value={bDate} onChange={(e) => setBDate(e.target.value)} className="w-full px-2 py-2 border border-zinc-300 rounded-lg text-xs" />
            </FormField>
            <FormField label="Start Hr" required>
              <input type="number" min={0} max={23} value={bStart} onChange={(e) => setBStart(Number(e.target.value))} className="w-full px-2 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="End Hr" required>
              <input type="number" min={1} max={24} value={bEnd} onChange={(e) => setBEnd(Number(e.target.value))} className="w-full px-2 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowBookModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Reserve Slot</LoadingButton>
          </div>
        </form>
      </Modal>

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : (
        <>
          {tab === "amenities" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Amenity</th>
                    <th className="px-4 py-3">Resident</th>
                    <th className="px-4 py-3">Date</th>
                    <th className="px-4 py-3">Time Slot</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {bookings.map((b) => (
                    <tr key={b.id}>
                      <td className="px-4 py-3 font-medium text-zinc-900">{b.amenity.name}</td>
                      <td className="px-4 py-3 text-zinc-700">{b.resident.fullName}</td>
                      <td className="px-4 py-3 text-zinc-600">{b.bookingDate}</td>
                      <td className="px-4 py-3 font-mono text-xs text-zinc-800">{b.startHour}:00 – {b.endHour}:00</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {tab === "feedback" && (
            <div className="space-y-3">
              {feedbacks.length === 0 ? (
                <div className="bg-white p-8 rounded-xl border border-zinc-200 text-center text-sm text-zinc-500">
                  No resident pulse feedback submitted yet.
                </div>
              ) : (
                feedbacks.map((f) => (
                  <div key={f.id} className="bg-white p-4 rounded-xl border border-zinc-200/80 shadow-xs flex justify-between">
                    <div>
                      <p className="text-sm font-medium text-zinc-900">{f.resident.fullName} • {f.category}</p>
                      <p className="text-xs text-zinc-600 mt-0.5">{f.comment || "No comment"}</p>
                    </div>
                    <span className="text-sm font-semibold text-zinc-900">{f.rating}/5 ★</span>
                  </div>
                ))
              )}
            </div>
          )}

          {tab === "roommates" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Opted-In Resident</th>
                    <th className="px-4 py-3">Sleep Schedule</th>
                    <th className="px-4 py-3">Study Environment</th>
                    <th className="px-4 py-3">Cleanliness</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {peers.map((p) => (
                    <tr key={p.id}>
                      <td className="px-4 py-3 font-medium text-zinc-900">{p.resident.fullName}</td>
                      <td className="px-4 py-3 text-zinc-700">{p.sleepSchedule}</td>
                      <td className="px-4 py-3 text-zinc-700">{p.studyEnvironment}</td>
                      <td className="px-4 py-3 text-zinc-700">{p.cleanliness}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </>
  );
}
