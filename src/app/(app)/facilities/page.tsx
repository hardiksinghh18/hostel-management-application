"use client";

import React, { useEffect, useState, useCallback } from "react";
import { formatINR, rupeesToPaise } from "@/lib/currency";
import { TableSkeleton } from "@/components/Skeleton";
import { Modal } from "@/components/Modal";
import { FormField } from "@/components/FormField";
import { LoadingButton } from "@/components/LoadingButton";
import { CheckCircle2, Plus, Utensils, Zap, Sparkles, Package, ClipboardList } from "lucide-react";

const FACILITY_TABS = [
  { id: "mess" as const, label: "Mess & Meals", icon: Utensils, roles: ["OWNER", "ADMIN", "MESS_STAFF"] },
  { id: "utilities" as const, label: "Utilities & Splits", icon: Zap, roles: ["OWNER", "ADMIN", "ACCOUNTANT"] },
  { id: "housekeeping" as const, label: "Housekeeping", icon: Sparkles, roles: ["OWNER", "ADMIN", "HOUSEKEEPING"] },
  { id: "assets" as const, label: "Assets & Stock", icon: Package, roles: ["OWNER", "ADMIN", "MAINTENANCE", "HOUSEKEEPING"] },
  { id: "inspections" as const, label: "Inspections", icon: ClipboardList, roles: ["OWNER", "ADMIN", "WARDEN"] },
];

export default function FacilitiesPage() {
  const [userRole, setUserRole] = useState<string>("");
  const [tab, setTab] = useState<"mess" | "utilities" | "housekeeping" | "assets" | "inspections">("mess");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const [properties, setProperties] = useState<{ id: string; name: string }[]>([]);
  const [propertyId, setPropertyId] = useState("");
  const [rooms, setRooms] = useState<{ id: string; roomNumber: string; beds: { id: string; bedCode: string }[] }[]>([]);

  const [menus, setMenus] = useState<{ id: string; menuDate: string; mealType: string; items: string; property: { name: string } }[]>([]);
  const [mealCounts, setMealCounts] = useState({ BREAKFAST: 0, LUNCH: 0, DINNER: 0 });
  const [readings, setReadings] = useState<{ id: string; utilityType: string; billingPeriod: string; previousReading: number; currentReading: number; totalAmountPaise: number; splitCount: number; room: { roomNumber: string } }[]>([]);
  const [tasks, setTasks] = useState<{ id: string; taskType: string; status: string; notes: string | null; room: { roomNumber: string } | null; bed: { bedCode: string; status: string } | null }[]>([]);
  const [assets, setAssets] = useState<{ id: string; assetTag: string; name: string; category: string; condition: string; quantity: number; minStock: number; room: { roomNumber: string } | null }[]>([]);
  const [inspections, setInspections] = useState<{ id: string; inspectionType: string; checklistSummary: string; damageNotes: string | null; estimatedCostPaise: number; disputed: boolean; room: { roomNumber: string } }[]>([]);

  const [showMenuModal, setShowMenuModal] = useState(false);
  const [showMeterModal, setShowMeterModal] = useState(false);
  const [showTaskModal, setShowTaskModal] = useState(false);
  const [showAssetModal, setShowAssetModal] = useState(false);
  const [showInspModal, setShowInspModal] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const today = new Date().toISOString().slice(0, 10);

  // Menu form
  const [mealType, setMealType] = useState<"BREAKFAST" | "LUNCH" | "DINNER">("LUNCH");
  const [menuItems, setMenuItems] = useState("");

  // Meter form
  const [mRoomId, setMRoomId] = useState("");
  const [mPeriod, setMPeriod] = useState("2026-12");
  const [mPrev, setMPrev] = useState(100);
  const [mCurr, setMCurr] = useState(150);
  const [mRateRupees, setMRateRupees] = useState(8);
  const [mReset, setMReset] = useState(false);

  // Housekeeping form
  const [hBedId, setHBedId] = useState("");
  const [hNotes, setHNotes] = useState("Turnover cleaning before check-in");

  // Asset form
  const [aTag, setATag] = useState("");
  const [aName, setAName] = useState("");
  const [aCategory, setACategory] = useState("Furniture");
  const [aQty, setAQty] = useState(1);
  const [aMin, setAMin] = useState(0);

  // Inspection form
  const [iRoomId, setIRoomId] = useState("");
  const [iType, setIType] = useState<"MOVE_IN" | "MOVE_OUT" | "ROUTINE">("MOVE_OUT");
  const [iSummary, setISummary] = useState("");
  const [iDamage, setIDamage] = useState("");
  const [iCostRupees, setICostRupees] = useState(0);

  const loadAll = useCallback(async () => {
    try {
      const meRes = await fetch("/api/auth/me");
      let role = "";
      if (meRes.ok) {
        const me = await meRes.json();
        role = me.user?.role ?? "";
        setUserRole(role);
        const allowed = FACILITY_TABS.filter((t) => t.roles.includes(role));
        if (allowed.length > 0 && !allowed.some((t) => t.id === tab)) {
          setTab(allowed[0].id);
        }
      }

      const can = (tabId: string) => {
        const cfg = FACILITY_TABS.find((t) => t.id === tabId);
        return !role || Boolean(cfg?.roles.includes(role));
      };

      const [pRes, messRes, uRes, hRes, aRes, iRes] = await Promise.all([
        fetch("/api/properties"),
        can("mess") ? fetch(`/api/mess?date=${today}`) : Promise.resolve(null),
        can("utilities") ? fetch("/api/utilities") : Promise.resolve(null),
        can("housekeeping") ? fetch("/api/housekeeping") : Promise.resolve(null),
        can("assets") ? fetch("/api/assets") : Promise.resolve(null),
        can("inspections") ? fetch("/api/inspections") : Promise.resolve(null),
      ]);
      let activeProp = propertyId;
      if (pRes.ok) {
        const p = await pRes.json();
        setProperties(p.properties);
        if (p.properties.length > 0 && !activeProp) {
          activeProp = p.properties[0].id;
          setPropertyId(activeProp);
        }
      }
      if (activeProp) {
        const rRes = await fetch(`/api/properties/${activeProp}/rooms`);
        if (rRes.ok) {
          const rData = await rRes.json();
          setRooms(rData.rooms);
          if (rData.rooms.length > 0 && !mRoomId) {
            setMRoomId(rData.rooms[0].id);
            setIRoomId(rData.rooms[0].id);
          }
        }
      }
      if (messRes && messRes.ok) {
        const m = await messRes.json();
        setMenus(m.menus);
        setMealCounts(m.counts);
      }
      if (uRes && uRes.ok) setReadings((await uRes.json()).readings);
      if (hRes && hRes.ok) setTasks((await hRes.json()).tasks);
      if (aRes && aRes.ok) setAssets((await aRes.json()).assets);
      if (iRes && iRes.ok) setInspections((await iRes.json()).inspections);
    } finally {
      setLoading(false);
    }
  }, [propertyId, mRoomId, today, tab]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  async function submitMenu(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/mess", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "MENU",
          propertyId,
          menuDate: today,
          mealType,
          items: menuItems,
        }),
      });
      if (!res.ok) {
        setError((await res.json()).error || "Failed to save menu");
        return;
      }
      setShowMenuModal(false);
      setMenuItems("");
      setSuccessMsg("Mess menu published.");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitMeter(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/utilities", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          roomId: mRoomId,
          utilityType: "ELECTRICITY",
          billingPeriod: mPeriod,
          previousReading: Number(mPrev),
          currentReading: Number(mCurr),
          ratePerUnitPaise: rupeesToPaise(Number(mRateRupees)),
          isMeterReset: mReset,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to record meter reading");
        return;
      }
      setShowMeterModal(false);
      setSuccessMsg(`Meter recorded & split across ${data.chargedResidents} resident(s) (${formatINR(data.perResidentPaise)} each).`);
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitTask(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/housekeeping", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          bedId: hBedId || undefined,
          taskType: "BED_TURNOVER",
          notes: hNotes,
        }),
      });
      if (!res.ok) {
        setError((await res.json()).error || "Failed to create task");
        return;
      }
      setShowTaskModal(false);
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function completeTask(taskId: string) {
    setBusyId(`hk:${taskId}`);
    setError("");
    try {
      const res = await fetch("/api/housekeeping", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskId }),
      });
      const data = await res.json();
      if (res.ok) {
        setSuccessMsg(
          data.releasedBedId
            ? "Cleaning completed and bed released to VACANT."
            : "Housekeeping task completed."
        );
        await loadAll();
      }
    } finally {
      setBusyId(null);
    }
  }

  async function submitAsset(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/assets", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          assetTag: aTag,
          name: aName,
          category: aCategory,
          quantity: Number(aQty),
          minStock: Number(aMin),
        }),
      });
      if (!res.ok) {
        setError((await res.json()).error || "Failed to add asset");
        return;
      }
      setShowAssetModal(false);
      setATag("");
      setAName("");
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  async function submitInspection(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/inspections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          propertyId,
          roomId: iRoomId,
          inspectionType: iType,
          checklistSummary: iSummary,
          damageNotes: iDamage || undefined,
          estimatedCostPaise: rupeesToPaise(Number(iCostRupees)),
        }),
      });
      if (!res.ok) {
        setError((await res.json()).error || "Failed to record inspection");
        return;
      }
      setShowInspModal(false);
      setISummary("");
      setIDamage("");
      setICostRupees(0);
      await loadAll();
    } finally {
      setSubmitting(false);
    }
  }

  const allBeds = rooms.flatMap((r) => r.beds);
  const visibleTabs = userRole
    ? FACILITY_TABS.filter((t) => t.roles.includes(userRole))
    : FACILITY_TABS;
  const activeTab = visibleTabs.some((t) => t.id === tab) ? tab : (visibleTabs[0]?.id ?? "assets");

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Facilities, Mess & Utilities
          </h1>
          <p className="text-sm text-zinc-500">
            Meal planning, electricity meter splits, bed turnover cleaning, assets, and inspections.
          </p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {activeTab === "mess" && (
            <button onClick={() => setShowMenuModal(true)} className="px-3.5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Set Menu
            </button>
          )}
          {activeTab === "utilities" && (
            <button onClick={() => setShowMeterModal(true)} className="px-3.5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Record Meter
            </button>
          )}
          {activeTab === "housekeeping" && (
            <button onClick={() => setShowTaskModal(true)} className="px-3.5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> New Cleaning Task
            </button>
          )}
          {activeTab === "assets" && (
            <button onClick={() => setShowAssetModal(true)} className="px-3.5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Add Asset
            </button>
          )}
          {activeTab === "inspections" && (
            <button onClick={() => setShowInspModal(true)} className="px-3.5 py-2 bg-zinc-950 text-white text-sm font-medium rounded-lg flex items-center gap-1.5">
              <Plus className="w-4 h-4" /> Log Inspection
            </button>
          )}
        </div>
      </div>

      {error && <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">{error}</div>}
      {successMsg && (
        <div className="mb-4 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4" /> {successMsg}
        </div>
      )}

      <div className="flex gap-2 border-b border-zinc-200 mb-5 overflow-x-auto">
        {visibleTabs.map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-sm font-medium border-b-2 whitespace-nowrap flex items-center gap-1.5 transition ${
                activeTab === t.id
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
      <Modal open={showMenuModal} onClose={() => setShowMenuModal(false)} title={`Set Mess Menu (${today})`} maxWidthClass="max-w-md">
        <form onSubmit={submitMenu} className="space-y-4">
          <FormField label="Meal Period" required>
            <select value={mealType} onChange={(e) => setMealType(e.target.value as typeof mealType)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              <option value="BREAKFAST">Breakfast</option>
              <option value="LUNCH">Lunch</option>
              <option value="DINNER">Dinner</option>
            </select>
          </FormField>
          <FormField label="Menu Items" required>
            <textarea required rows={3} placeholder="e.g. Dal Tadka, Jeera Rice, Paneer, Roti" value={menuItems} onChange={(e) => setMenuItems(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowMenuModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Save Menu</LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showMeterModal} onClose={() => setShowMeterModal(false)} title="Record Electricity Meter & Auto-Split" maxWidthClass="max-w-md">
        <form onSubmit={submitMeter} className="space-y-4">
          <FormField label="Room" required>
            <select value={mRoomId} onChange={(e) => setMRoomId(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              {rooms.map((r) => <option key={r.id} value={r.id}>Room {r.roomNumber}</option>)}
            </select>
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Previous Reading" required>
              <input type="number" value={mPrev} onChange={(e) => setMPrev(Number(e.target.value))} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Current Reading" required>
              <input type="number" value={mCurr} onChange={(e) => setMCurr(Number(e.target.value))} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Billing Period" required>
              <input type="month" value={mPeriod} onChange={(e) => setMPeriod(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Rate (₹/unit)" required>
              <input type="number" value={mRateRupees} onChange={(e) => setMRateRupees(Number(e.target.value))} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
          </div>
          <label className="flex items-center gap-2 text-xs text-zinc-700">
            <input type="checkbox" checked={mReset} onChange={(e) => setMReset(e.target.checked)} />
            Documented Meter Reset (allows current &lt; previous)
          </label>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowMeterModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Record & Split</LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showTaskModal} onClose={() => setShowTaskModal(false)} title="Create Housekeeping Task" maxWidthClass="max-w-md">
        <form onSubmit={submitTask} className="space-y-4">
          <FormField label="Bed (optional)">
            <select value={hBedId} onChange={(e) => setHBedId(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
              <option value="">General Area</option>
              {allBeds.map((b) => <option key={b.id} value={b.id}>{b.bedCode}</option>)}
            </select>
          </FormField>
          <FormField label="Notes" required>
            <input required value={hNotes} onChange={(e) => setHNotes(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowTaskModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Create Task</LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showAssetModal} onClose={() => setShowAssetModal(false)} title="Add Asset / Inventory Item" maxWidthClass="max-w-md">
        <form onSubmit={submitAsset} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Asset Tag" required>
              <input required placeholder="AST-101" value={aTag} onChange={(e) => setATag(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Category" required>
              <input required value={aCategory} onChange={(e) => setACategory(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
          </div>
          <FormField label="Asset Name" required>
            <input required placeholder="Study Desk / Mattress" value={aName} onChange={(e) => setAName(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Quantity" required>
              <input type="number" value={aQty} onChange={(e) => setAQty(Number(e.target.value))} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Min Stock Alert" required>
              <input type="number" value={aMin} onChange={(e) => setAMin(Number(e.target.value))} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowAssetModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Save Asset</LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal open={showInspModal} onClose={() => setShowInspModal(false)} title="Log Room Inspection" maxWidthClass="max-w-md">
        <form onSubmit={submitInspection} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Room" required>
              <select value={iRoomId} onChange={(e) => setIRoomId(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
                {rooms.map((r) => <option key={r.id} value={r.id}>Room {r.roomNumber}</option>)}
              </select>
            </FormField>
            <FormField label="Type" required>
              <select value={iType} onChange={(e) => setIType(e.target.value as typeof iType)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm">
                <option value="MOVE_IN">Move-In</option>
                <option value="MOVE_OUT">Move-Out</option>
                <option value="ROUTINE">Routine</option>
              </select>
            </FormField>
          </div>
          <FormField label="Checklist Summary" required>
            <input required placeholder="Walls, furniture, locks checked" value={iSummary} onChange={(e) => setISummary(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
          </FormField>
          <div className="grid grid-cols-2 gap-3">
            <FormField label="Damage Notes">
              <input placeholder="Optional" value={iDamage} onChange={(e) => setIDamage(e.target.value)} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
            <FormField label="Est. Repair (₹)">
              <input type="number" value={iCostRupees} onChange={(e) => setICostRupees(Number(e.target.value))} className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm" />
            </FormField>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setShowInspModal(false)} className="px-4 py-2 text-sm text-zinc-600">Cancel</button>
            <LoadingButton type="submit" loading={submitting} className="px-4 py-2 bg-zinc-950 text-white text-sm rounded-lg">Save Inspection</LoadingButton>
          </div>
        </form>
      </Modal>

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : (
        <>
          {activeTab === "mess" && (
            <div className="space-y-5">
              <div className="grid grid-cols-3 gap-4">
                {(["BREAKFAST", "LUNCH", "DINNER"] as const).map((m) => (
                  <div key={m} className="bg-white p-4 rounded-xl border border-zinc-200/80 shadow-xs">
                    <p className="text-xs text-zinc-500 font-medium">{m} Opt-Ins ({today})</p>
                    <p className="text-2xl font-semibold text-zinc-950 mt-1">{mealCounts[m]}</p>
                  </div>
                ))}
              </div>
              <div className="bg-white rounded-xl border border-zinc-200/80 overflow-hidden shadow-xs">
                <table className="w-full text-sm text-left">
                  <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                    <tr>
                      <th className="px-4 py-3">Date</th>
                      <th className="px-4 py-3">Meal</th>
                      <th className="px-4 py-3">Items</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-100">
                    {menus.map((m) => (
                      <tr key={m.id}>
                        <td className="px-4 py-3 text-xs text-zinc-500">{m.menuDate}</td>
                        <td className="px-4 py-3 font-medium text-zinc-900">{m.mealType}</td>
                        <td className="px-4 py-3 text-zinc-700">{m.items}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {activeTab === "utilities" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Period</th>
                    <th className="px-4 py-3">Reading</th>
                    <th className="px-4 py-3">Split</th>
                    <th className="px-4 py-3 text-right">Total Billed</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {readings.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-3 font-medium text-zinc-900">Room {r.room.roomNumber}</td>
                      <td className="px-4 py-3 text-zinc-600">{r.billingPeriod}</td>
                      <td className="px-4 py-3 text-zinc-700">{r.previousReading} → {r.currentReading}</td>
                      <td className="px-4 py-3 text-zinc-600">{r.splitCount} resident(s)</td>
                      <td className="px-4 py-3 text-right font-semibold text-zinc-900">{formatINR(r.totalAmountPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "housekeeping" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Bed / Notes</th>
                    <th className="px-4 py-3">Status</th>
                    <th className="px-4 py-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {tasks.map((t) => (
                    <tr key={t.id}>
                      <td className="px-4 py-3 font-medium text-zinc-900">{t.taskType}</td>
                      <td className="px-4 py-3 text-zinc-700">
                        {t.bed ? `Bed ${t.bed.bedCode} (${t.bed.status})` : "General"} {t.notes ? `• ${t.notes}` : ""}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-zinc-100 text-zinc-800">{t.status}</span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {t.status !== "COMPLETED" && (
                          <LoadingButton
                            loading={busyId === `hk:${t.id}`}
                            onClick={() => completeTask(t.id)}
                            className="text-xs px-3 py-1.5 rounded bg-emerald-600 text-white"
                          >
                            Complete & Release Bed
                          </LoadingButton>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "assets" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Tag</th>
                    <th className="px-4 py-3">Item</th>
                    <th className="px-4 py-3">Category</th>
                    <th className="px-4 py-3">Qty</th>
                    <th className="px-4 py-3">Condition</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {assets.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-3 font-mono text-xs text-zinc-700">{a.assetTag}</td>
                      <td className="px-4 py-3 font-medium text-zinc-900">{a.name}</td>
                      <td className="px-4 py-3 text-zinc-600">{a.category}</td>
                      <td className="px-4 py-3">
                        {a.quantity}{" "}
                        {a.quantity <= a.minStock && (
                          <span className="ml-1 text-[10px] px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 font-semibold">LOW</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs font-medium text-zinc-700">{a.condition}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {activeTab === "inspections" && (
            <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
              <table className="w-full text-sm text-left">
                <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase border-b border-zinc-200/80">
                  <tr>
                    <th className="px-4 py-3">Room</th>
                    <th className="px-4 py-3">Type</th>
                    <th className="px-4 py-3">Checklist & Damage</th>
                    <th className="px-4 py-3 text-right">Est. Cost</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {inspections.map((ins) => (
                    <tr key={ins.id}>
                      <td className="px-4 py-3 font-medium text-zinc-900">Room {ins.room.roomNumber}</td>
                      <td className="px-4 py-3 text-xs font-semibold text-zinc-700">{ins.inspectionType}</td>
                      <td className="px-4 py-3 text-zinc-700">
                        {ins.checklistSummary}
                        {ins.damageNotes && <p className="text-xs text-rose-600">{ins.damageNotes}</p>}
                      </td>
                      <td className="px-4 py-3 text-right font-semibold text-zinc-900">{formatINR(ins.estimatedCostPaise)}</td>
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
