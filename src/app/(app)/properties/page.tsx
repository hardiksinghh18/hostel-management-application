"use client";

import React, { useEffect, useState, useCallback } from "react";
import { formatINR, rupeesToPaise } from "@/lib/currency";
import { BoardSkeleton } from "@/components/Skeleton";
import { FormField, inputTone } from "@/components/FormField";
import { Modal } from "@/components/Modal";
import { LoadingButton } from "@/components/LoadingButton";
import {
  propertyFormSchema,
  roomFormSchema,
  validateWithZod,
  type FieldErrors,
} from "@/lib/validations";
import { Plus, BedDouble, Building2, Wrench, Sparkles, CheckCircle2 } from "lucide-react";
import { useCurrentUser } from "@/components/AppShell";

interface PropertySummary {
  id: string;
  name: string;
  address: string;
  city: string;
  totalFloors: number;
  roomCount: number;
  physicalCapacity: number;
  sellableCapacity: number;
  counts: {
    VACANT: number;
    RESERVED: number;
    OCCUPIED: number;
    CLEANING: number;
    MAINTENANCE: number;
  };
}

interface BedItem {
  id: string;
  bedCode: string;
  status: "VACANT" | "RESERVED" | "OCCUPIED" | "CLEANING" | "MAINTENANCE";
  monthlyRentPaise: number;
  depositPaise: number;
  stays?: {
    id: string;
    status: string;
    resident: { id: string; fullName: string; phone: string };
  }[];
}

interface RoomItem {
  id: string;
  roomNumber: string;
  floor: number;
  roomType: string;
  capacity: number;
  defaultRentPaise: number;
  beds: BedItem[];
}

const BED_STATUS_STYLES: Record<
  BedItem["status"],
  { bg: string; border: string; text: string; badge: string; label: string }
> = {
  VACANT: {
    bg: "bg-emerald-50/60",
    border: "border-emerald-200",
    text: "text-emerald-900",
    badge: "bg-emerald-100 text-emerald-800",
    label: "Vacant",
  },
  OCCUPIED: {
    bg: "bg-zinc-100/80",
    border: "border-zinc-300",
    text: "text-zinc-900",
    badge: "bg-zinc-900 text-white",
    label: "Occupied",
  },
  RESERVED: {
    bg: "bg-amber-50/70",
    border: "border-amber-200",
    text: "text-amber-900",
    badge: "bg-amber-100 text-amber-800",
    label: "Reserved",
  },
  CLEANING: {
    bg: "bg-sky-50/60",
    border: "border-sky-200",
    text: "text-sky-900",
    badge: "bg-sky-100 text-sky-800",
    label: "Cleaning",
  },
  MAINTENANCE: {
    bg: "bg-rose-50/70",
    border: "border-rose-200",
    text: "text-rose-900",
    badge: "bg-rose-100 text-rose-800",
    label: "Maintenance",
  },
};

export default function PropertiesPage() {
  const currentUser = useCurrentUser();
  const role = currentUser?.role ?? "";
  const canManageProperties = role === "OWNER" || role === "ADMIN";
  const canUpdateBedStatus = role === "OWNER" || role === "ADMIN" || role === "MAINTENANCE";
  const [properties, setProperties] = useState<PropertySummary[]>([]);
  const [selectedPropId, setSelectedPropId] = useState<string>("");
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [error, setError] = useState("");
  const [propErrors, setPropErrors] = useState<FieldErrors>({});
  const [roomErrors, setRoomErrors] = useState<FieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [busyBedAction, setBusyBedAction] = useState<string | null>(null);

  const [showPropForm, setShowPropForm] = useState(false);
  const [propName, setPropName] = useState("");
  const [propAddress, setPropAddress] = useState("");
  const [propCity, setPropCity] = useState("");
  const [propFloors, setPropFloors] = useState(3);

  const [showRoomForm, setShowRoomForm] = useState(false);
  const [roomNumber, setRoomNumber] = useState("");
  const [roomFloor, setRoomFloor] = useState(1);
  const [roomType, setRoomType] = useState<"SINGLE" | "DOUBLE" | "TRIPLE" | "DORMITORY">("DOUBLE");
  const [roomCapacity, setRoomCapacity] = useState(2);
  const [roomRent, setRoomRent] = useState(8500);
  const [roomDeposit] = useState(10000);

  const loadProperties = useCallback(async () => {
    try {
      const res = await fetch("/api/properties");
      const data = await res.json();
      if (res.ok) {
        setProperties(data.properties);
        if (data.properties.length > 0 && !selectedPropId) {
          setSelectedPropId(data.properties[0].id);
        }
      }
    } finally {
      setLoading(false);
    }
  }, [selectedPropId]);

  const loadRooms = useCallback(async (propId: string) => {
    if (!propId) return;
    setRoomsLoading(true);
    try {
      const res = await fetch(`/api/properties/${propId}/rooms`);
      const data = await res.json();
      if (res.ok) {
        setRooms(data.rooms);
      }
    } finally {
      setRoomsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProperties();
  }, [loadProperties]);

  useEffect(() => {
    if (!selectedPropId) return;
    let active = true;
    (async () => {
      try {
        const res = await fetch(`/api/properties/${selectedPropId}/rooms`);
        const data = await res.json();
        if (active && res.ok) {
          setRooms(data.rooms);
        }
      } finally {
        if (active) setRoomsLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedPropId]);

  async function handleCreateProperty(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = validateWithZod(propertyFormSchema, {
      name: propName,
      address: propAddress,
      city: propCity,
      totalFloors: propFloors,
    });
    if (!parsed.success) {
      setPropErrors(parsed.fieldErrors);
      return;
    }
    setPropErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/properties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create property");
        return;
      }
      setShowPropForm(false);
      setPropName("");
      setPropAddress("");
      setPropCity("");
      await loadProperties();
      setSelectedPropId(data.property.id);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = validateWithZod(roomFormSchema, {
      roomNumber,
      floor: roomFloor,
      roomType,
      capacity: roomCapacity,
      rentRupees: roomRent,
    });
    if (!parsed.success) {
      setRoomErrors(parsed.fieldErrors);
      return;
    }
    setRoomErrors({});
    setSubmitting(true);
    try {
      const res = await fetch(`/api/properties/${selectedPropId}/rooms`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          roomNumber: parsed.data.roomNumber,
          floor: parsed.data.floor,
          roomType: parsed.data.roomType,
          capacity: parsed.data.capacity,
          defaultRentPaise: rupeesToPaise(parsed.data.rentRupees),
          depositPaise: rupeesToPaise(Number(roomDeposit)),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Failed to create room");
        return;
      }
      setShowRoomForm(false);
      setRoomNumber("");
      await loadRooms(selectedPropId);
      await loadProperties();
    } finally {
      setSubmitting(false);
    }
  }

  async function handleBedStatusChange(bedId: string, newStatus: "VACANT" | "CLEANING" | "MAINTENANCE") {
    setError("");
    setBusyBedAction(`${bedId}:${newStatus}`);
    try {
      const res = await fetch(`/api/beds/${bedId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: newStatus }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Cannot update bed status");
        return;
      }
      await loadRooms(selectedPropId);
      await loadProperties();
    } finally {
      setBusyBedAction(null);
    }
  }

  const activeProperty = properties.find((p) => p.id === selectedPropId);

  return (
    <>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Properties & Occupancy Board
          </h1>
          <p className="text-sm text-zinc-500">
            Manage buildings, rooms, and real-time bed availability (physical vs. sellable capacity).
          </p>
        </div>
        {canManageProperties && (
          <div className="flex gap-2">
            <button
              onClick={() => {
                setShowPropForm(!showPropForm);
                setPropErrors({});
              }}
              className="px-3.5 py-2 bg-white border border-zinc-200 hover:bg-zinc-50 text-zinc-800 text-sm font-medium rounded-lg flex items-center gap-1.5 shadow-2xs"
            >
              <Plus className="w-4 h-4 text-zinc-500" />
              Add Property
            </button>
            {selectedPropId && (
              <button
                onClick={() => {
                  setShowRoomForm(!showRoomForm);
                  setRoomErrors({});
                }}
                className="px-3.5 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg flex items-center gap-1.5 shadow-2xs"
              >
                <Plus className="w-4 h-4" />
                Add Room & Beds
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      <Modal
        open={showPropForm}
        onClose={() => setShowPropForm(false)}
        title="Add Property"
        description="Configure a new hostel or PG building."
        maxWidthClass="max-w-lg"
      >
        <form noValidate onSubmit={handleCreateProperty} className="space-y-4">
          <FormField label="Property Name" required error={propErrors.name}>
            <input
              placeholder="e.g. Koramangala Block A"
              value={propName}
              onChange={(e) => setPropName(e.target.value)}
              className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(propErrors.name)}`}
            />
          </FormField>
          <FormField label="Address" required error={propErrors.address}>
            <input
              placeholder="Street & Locality"
              value={propAddress}
              onChange={(e) => setPropAddress(e.target.value)}
              className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(propErrors.address)}`}
            />
          </FormField>
          <div className="grid grid-cols-2 gap-3 items-start">
            <FormField label="City" required error={propErrors.city}>
              <input
                placeholder="e.g. Bengaluru"
                value={propCity}
                onChange={(e) => setPropCity(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(propErrors.city)}`}
              />
            </FormField>
            <FormField label="Floors" required error={propErrors.totalFloors}>
              <input
                type="number"
                value={propFloors}
                onChange={(e) => setPropFloors(Number(e.target.value))}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(propErrors.totalFloors)}`}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowPropForm(false)}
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
              Save Property
            </LoadingButton>
          </div>
        </form>
      </Modal>

      <Modal
        open={showRoomForm && Boolean(selectedPropId)}
        onClose={() => setShowRoomForm(false)}
        title="Add Room & Beds"
        description="Automatically generates individual bed records based on capacity."
        maxWidthClass="max-w-lg"
      >
        <form noValidate onSubmit={handleCreateRoom} className="space-y-4">
          <div className="grid grid-cols-2 gap-3 items-start">
            <FormField label="Room No" required error={roomErrors.roomNumber}>
              <input
                placeholder="101"
                value={roomNumber}
                onChange={(e) => setRoomNumber(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(roomErrors.roomNumber)}`}
              />
            </FormField>
            <FormField label="Floor" required error={roomErrors.floor}>
              <input
                type="number"
                value={roomFloor}
                onChange={(e) => setRoomFloor(Number(e.target.value))}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(roomErrors.floor)}`}
              />
            </FormField>
            <FormField label="Type" required error={roomErrors.roomType}>
              <select
                value={roomType}
                onChange={(e) => setRoomType(e.target.value as typeof roomType)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(roomErrors.roomType)}`}
              >
                <option value="SINGLE">Single</option>
                <option value="DOUBLE">Double</option>
                <option value="TRIPLE">Triple</option>
                <option value="DORMITORY">Dormitory</option>
              </select>
            </FormField>
            <FormField label="Beds" required error={roomErrors.capacity}>
              <input
                type="number"
                value={roomCapacity}
                onChange={(e) => setRoomCapacity(Number(e.target.value))}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(roomErrors.capacity)}`}
              />
            </FormField>
          </div>
          <FormField label="Monthly Rent (₹)" required error={roomErrors.rentRupees}>
            <input
              type="number"
              value={roomRent}
              onChange={(e) => setRoomRent(Number(e.target.value))}
              className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(roomErrors.rentRupees)}`}
            />
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowRoomForm(false)}
              className="px-4 py-2 text-sm text-zinc-600 hover:text-zinc-900"
            >
              Cancel
            </button>
            <LoadingButton
              type="submit"
              loading={submitting}
              loadingText="Creating..."
              className="px-5 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg"
            >
              Create Room
            </LoadingButton>
          </div>
        </form>
      </Modal>

      {loading ? (
        <BoardSkeleton />
      ) : properties.length === 0 ? (
        <div className="bg-white rounded-xl border border-zinc-200 p-10 text-center">
          <Building2 className="w-10 h-10 text-zinc-300 mx-auto mb-3" />
          <p className="text-zinc-800 font-medium">No properties yet</p>
          <p className="text-zinc-500 text-sm mt-1">
            Click &ldquo;Add Property&rdquo; to set up your first hostel or PG building.
          </p>
        </div>
      ) : (
        <>
          <div className="flex gap-2 overflow-x-auto pb-2 mb-5">
            {properties.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelectedPropId(p.id)}
                className={`px-4 py-2 rounded-lg text-sm font-medium border whitespace-nowrap transition ${
                  p.id === selectedPropId
                    ? "bg-zinc-950 text-white border-zinc-950 shadow-xs"
                    : "bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400"
                }`}
              >
                {p.name} ({p.counts.VACANT}/{p.sellableCapacity} vacant)
              </button>
            ))}
          </div>

          {activeProperty && (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 mb-6">
              <div className="bg-white p-3.5 rounded-xl border border-zinc-200/80 shadow-2xs">
                <p className="text-xs text-zinc-500">Physical / Sellable</p>
                <p className="text-lg font-semibold text-zinc-950">
                  {activeProperty.physicalCapacity} / {activeProperty.sellableCapacity}
                </p>
              </div>
              <div className="bg-white p-3.5 rounded-xl border border-emerald-200/80 shadow-2xs">
                <p className="text-xs text-emerald-700">Vacant</p>
                <p className="text-lg font-semibold text-emerald-900">{activeProperty.counts.VACANT}</p>
              </div>
              <div className="bg-white p-3.5 rounded-xl border border-zinc-300 shadow-2xs">
                <p className="text-xs text-zinc-600">Occupied</p>
                <p className="text-lg font-semibold text-zinc-950">{activeProperty.counts.OCCUPIED}</p>
              </div>
              <div className="bg-white p-3.5 rounded-xl border border-amber-200/80 shadow-2xs">
                <p className="text-xs text-amber-700">Reserved</p>
                <p className="text-lg font-semibold text-amber-900">{activeProperty.counts.RESERVED}</p>
              </div>
              <div className="bg-white p-3.5 rounded-xl border border-sky-200/80 shadow-2xs">
                <p className="text-xs text-sky-700">Cleaning</p>
                <p className="text-lg font-semibold text-sky-900">{activeProperty.counts.CLEANING}</p>
              </div>
              <div className="bg-white p-3.5 rounded-xl border border-rose-200/80 shadow-2xs">
                <p className="text-xs text-rose-700">Maintenance</p>
                <p className="text-lg font-semibold text-rose-900">{activeProperty.counts.MAINTENANCE}</p>
              </div>
            </div>
          )}

          {roomsLoading ? (
            <BoardSkeleton />
          ) : rooms.length === 0 ? (
            <div className="bg-white rounded-xl border border-zinc-200 p-8 text-center text-sm text-zinc-500">
              No rooms configured in this property yet. Click &ldquo;Add Room & Beds&rdquo; above.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {rooms.map((room) => (
                <div
                  key={room.id}
                  className="bg-white rounded-xl border border-zinc-200/80 p-4 shadow-xs"
                >
                  <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-zinc-100">
                    <h3 className="font-semibold text-sm text-zinc-950">
                      Room {room.roomNumber}{" "}
                      <span className="text-xs font-normal text-zinc-500">
                        • Floor {room.floor} • {room.roomType}
                      </span>
                    </h3>
                    <span className="text-xs font-medium text-zinc-600">
                      {formatINR(room.defaultRentPaise)}/mo
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {room.beds.map((bed) => {
                      const style = BED_STATUS_STYLES[bed.status];
                      const activeStay = bed.stays?.[0];
                      return (
                        <div
                          key={bed.id}
                          className={`p-3 rounded-lg border ${style.bg} ${style.border}`}
                        >
                          <div className="flex items-center justify-between mb-1">
                            <span className={`font-semibold text-sm flex items-center gap-1.5 ${style.text}`}>
                              <BedDouble className="w-4 h-4" />
                              {bed.bedCode}
                            </span>
                            <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${style.badge}`}>
                              {style.label}
                            </span>
                          </div>
                          <p className="text-xs text-zinc-600">
                            {formatINR(bed.monthlyRentPaise)}/mo • Dep {formatINR(bed.depositPaise)}
                          </p>
                          {activeStay ? (
                            <p className="text-xs font-medium text-zinc-900 mt-1.5 truncate">
                              Resident: {activeStay.resident.fullName}
                            </p>
                          ) : canUpdateBedStatus ? (
                            <div className="flex gap-1 mt-2.5 flex-wrap">
                              {bed.status !== "VACANT" && (
                                <LoadingButton
                                  loading={busyBedAction === `${bed.id}:VACANT`}
                                  disabled={Boolean(busyBedAction?.startsWith(`${bed.id}:`))}
                                  onClick={() => handleBedStatusChange(bed.id, "VACANT")}
                                  className="text-[10px] px-2 py-0.5 rounded bg-white border border-zinc-200 hover:border-emerald-500 hover:text-emerald-700 text-zinc-700"
                                >
                                  <CheckCircle2 className="w-3 h-3" /> Mark Vacant
                                </LoadingButton>
                              )}
                              {bed.status !== "CLEANING" && (
                                <LoadingButton
                                  loading={busyBedAction === `${bed.id}:CLEANING`}
                                  disabled={Boolean(busyBedAction?.startsWith(`${bed.id}:`))}
                                  onClick={() => handleBedStatusChange(bed.id, "CLEANING")}
                                  className="text-[10px] px-2 py-0.5 rounded bg-white border border-zinc-200 hover:border-sky-500 hover:text-sky-700 text-zinc-700"
                                >
                                  <Sparkles className="w-3 h-3" /> Cleaning
                                </LoadingButton>
                              )}
                              {bed.status !== "MAINTENANCE" && (
                                <LoadingButton
                                  loading={busyBedAction === `${bed.id}:MAINTENANCE`}
                                  disabled={Boolean(busyBedAction?.startsWith(`${bed.id}:`))}
                                  onClick={() => handleBedStatusChange(bed.id, "MAINTENANCE")}
                                  className="text-[10px] px-2 py-0.5 rounded bg-white border border-zinc-200 hover:border-rose-500 hover:text-rose-700 text-zinc-700"
                                >
                                  <Wrench className="w-3 h-3" /> Repair
                                </LoadingButton>
                              )}
                                </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </>
  );
}
