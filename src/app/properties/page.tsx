"use client";

import React, { useEffect, useState, useCallback } from "react";
import { AppShell } from "@/components/AppShell";
import { formatINR, rupeesToPaise } from "@/lib/currency";
import { Plus, BedDouble, Building2, Wrench, Sparkles, CheckCircle2, Clock } from "lucide-react";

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
  { bg: string; border: string; text: string; label: string }
> = {
  VACANT: { bg: "bg-emerald-50", border: "border-emerald-300", text: "text-emerald-800", label: "Vacant" },
  OCCUPIED: { bg: "bg-indigo-50", border: "border-indigo-300", text: "text-indigo-800", label: "Occupied" },
  RESERVED: { bg: "bg-amber-50", border: "border-amber-300", text: "text-amber-800", label: "Reserved" },
  CLEANING: { bg: "bg-sky-50", border: "border-sky-300", text: "text-sky-800", label: "Cleaning" },
  MAINTENANCE: { bg: "bg-rose-50", border: "border-rose-300", text: "text-rose-800", label: "Maintenance" },
};

export default function PropertiesPage() {
  const [properties, setProperties] = useState<PropertySummary[]>([]);
  const [selectedPropId, setSelectedPropId] = useState<string>("");
  const [rooms, setRooms] = useState<RoomItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Add Property Modal
  const [showPropForm, setShowPropForm] = useState(false);
  const [propName, setPropName] = useState("");
  const [propAddress, setPropAddress] = useState("");
  const [propCity, setPropCity] = useState("");
  const [propFloors, setPropFloors] = useState(3);

  // Add Room Modal
  const [showRoomForm, setShowRoomForm] = useState(false);
  const [roomNumber, setRoomNumber] = useState("");
  const [roomFloor, setRoomFloor] = useState(1);
  const [roomType, setRoomType] = useState<"SINGLE" | "DOUBLE" | "TRIPLE" | "DORMITORY">("DOUBLE");
  const [roomCapacity, setRoomCapacity] = useState(2);
  const [roomRent, setRoomRent] = useState(8500);
  const [roomDeposit, setRoomDeposit] = useState(10000);

  const loadProperties = useCallback(async () => {
    setLoading(true);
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
    const res = await fetch(`/api/properties/${propId}/rooms`);
    const data = await res.json();
    if (res.ok) {
      setRooms(data.rooms);
    }
  }, []);

  useEffect(() => {
    loadProperties();
  }, [loadProperties]);

  useEffect(() => {
    if (selectedPropId) {
      loadRooms(selectedPropId);
    }
  }, [selectedPropId, loadRooms]);

  async function handleCreateProperty(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/properties", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: propName,
        address: propAddress,
        city: propCity,
        totalFloors: Number(propFloors),
      }),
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
  }

  async function handleCreateRoom(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch(`/api/properties/${selectedPropId}/rooms`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        roomNumber,
        floor: Number(roomFloor),
        roomType,
        capacity: Number(roomCapacity),
        defaultRentPaise: rupeesToPaise(Number(roomRent)),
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
  }

  async function handleBedStatusChange(bedId: string, newStatus: "VACANT" | "CLEANING" | "MAINTENANCE") {
    setError("");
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
  }

  const activeProperty = properties.find((p) => p.id === selectedPropId);

  return (
    <AppShell>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Properties & Occupancy Board</h1>
          <p className="text-sm text-slate-500">
            Manage buildings, rooms, and real-time bed availability (physical vs. sellable capacity).
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => setShowPropForm(!showPropForm)}
            className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-medium rounded-lg flex items-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            Add Property
          </button>
          {selectedPropId && (
            <button
              onClick={() => setShowRoomForm(!showRoomForm)}
              className="px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              Add Room & Beds
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      {/* Property Form */}
      {showPropForm && (
        <form
          onSubmit={handleCreateProperty}
          className="mb-6 bg-white p-5 rounded-xl border border-slate-200 shadow-sm grid grid-cols-1 md:grid-cols-4 gap-4"
        >
          <input
            required
            placeholder="Property Name (e.g. Koramangala Block A)"
            value={propName}
            onChange={(e) => setPropName(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
          />
          <input
            required
            placeholder="Address"
            value={propAddress}
            onChange={(e) => setPropAddress(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
          />
          <input
            required
            placeholder="City (e.g. Bengaluru)"
            value={propCity}
            onChange={(e) => setPropCity(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
          />
          <div className="flex gap-2">
            <input
              type="number"
              min={1}
              max={50}
              value={propFloors}
              onChange={(e) => setPropFloors(Number(e.target.value))}
              className="w-20 px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
              title="Floors"
            />
            <button
              type="submit"
              className="flex-1 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg px-4"
            >
              Save
            </button>
          </div>
        </form>
      )}

      {/* Room Form */}
      {showRoomForm && selectedPropId && (
        <form
          onSubmit={handleCreateRoom}
          className="mb-6 bg-white p-5 rounded-xl border border-indigo-200 shadow-sm grid grid-cols-2 md:grid-cols-6 gap-3"
        >
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Room No</label>
            <input
              required
              placeholder="101"
              value={roomNumber}
              onChange={(e) => setRoomNumber(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Floor</label>
            <input
              type="number"
              min={0}
              value={roomFloor}
              onChange={(e) => setRoomFloor(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Type</label>
            <select
              value={roomType}
              onChange={(e) => setRoomType(e.target.value as typeof roomType)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
            >
              <option value="SINGLE">Single</option>
              <option value="DOUBLE">Double</option>
              <option value="TRIPLE">Triple</option>
              <option value="DORMITORY">Dormitory</option>
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Beds</label>
            <input
              type="number"
              min={1}
              max={20}
              value={roomCapacity}
              onChange={(e) => setRoomCapacity(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
            />
          </div>
          <div>
            <label className="block text-[11px] font-medium text-slate-600 mb-1">Rent (₹/mo)</label>
            <input
              type="number"
              min={100}
              value={roomRent}
              onChange={(e) => setRoomRent(Number(e.target.value))}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
            />
          </div>
          <div className="flex items-end">
            <button
              type="submit"
              className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg"
            >
              Create Room
            </button>
          </div>
        </form>
      )}

      {/* Property Tabs */}
      {loading ? (
        <div className="text-sm text-slate-500">Loading properties...</div>
      ) : properties.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-10 text-center">
          <Building2 className="w-10 h-10 text-slate-300 mx-auto mb-3" />
          <p className="text-slate-700 font-medium">No properties yet</p>
          <p className="text-slate-500 text-sm mt-1">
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
                    ? "bg-indigo-600 text-white border-indigo-600"
                    : "bg-white text-slate-700 border-slate-200 hover:border-indigo-300"
                }`}
              >
                {p.name} ({p.counts.VACANT}/{p.sellableCapacity} vacant)
              </button>
            ))}
          </div>

          {activeProperty && (
            <div className="grid grid-cols-2 sm:grid-cols-6 gap-3 mb-6">
              <div className="bg-white p-3.5 rounded-xl border border-slate-200">
                <p className="text-xs text-slate-500">Physical / Sellable</p>
                <p className="text-lg font-bold text-slate-900">
                  {activeProperty.physicalCapacity} / {activeProperty.sellableCapacity}
                </p>
              </div>
              <div className="bg-emerald-50 p-3.5 rounded-xl border border-emerald-200">
                <p className="text-xs text-emerald-700">Vacant</p>
                <p className="text-lg font-bold text-emerald-900">{activeProperty.counts.VACANT}</p>
              </div>
              <div className="bg-indigo-50 p-3.5 rounded-xl border border-indigo-200">
                <p className="text-xs text-indigo-700">Occupied</p>
                <p className="text-lg font-bold text-indigo-900">{activeProperty.counts.OCCUPIED}</p>
              </div>
              <div className="bg-amber-50 p-3.5 rounded-xl border border-amber-200">
                <p className="text-xs text-amber-700">Reserved</p>
                <p className="text-lg font-bold text-amber-900">{activeProperty.counts.RESERVED}</p>
              </div>
              <div className="bg-sky-50 p-3.5 rounded-xl border border-sky-200">
                <p className="text-xs text-sky-700">Cleaning</p>
                <p className="text-lg font-bold text-sky-900">{activeProperty.counts.CLEANING}</p>
              </div>
              <div className="bg-rose-50 p-3.5 rounded-xl border border-rose-200">
                <p className="text-xs text-rose-700">Maintenance</p>
                <p className="text-lg font-bold text-rose-900">{activeProperty.counts.MAINTENANCE}</p>
              </div>
            </div>
          )}

          {/* Room & Bed Grid */}
          {rooms.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
              No rooms configured in this property yet. Click &ldquo;Add Room & Beds&rdquo; above.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {rooms.map((room) => (
                <div
                  key={room.id}
                  className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm"
                >
                  <div className="flex items-center justify-between mb-3 pb-2 border-b border-slate-100">
                    <div>
                      <h3 className="font-semibold text-slate-900">
                        Room {room.roomNumber}{" "}
                        <span className="text-xs font-normal text-slate-500">
                          • Floor {room.floor} • {room.roomType}
                        </span>
                      </h3>
                    </div>
                    <span className="text-xs font-medium text-slate-600">
                      Default {formatINR(room.defaultRentPaise)}/mo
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
                            <span className={`text-[10px] font-bold uppercase px-1.5 py-0.5 rounded bg-white/80 ${style.text}`}>
                              {style.label}
                            </span>
                          </div>
                          <p className="text-xs text-slate-600">
                            {formatINR(bed.monthlyRentPaise)}/mo • Dep {formatINR(bed.depositPaise)}
                          </p>
                          {activeStay ? (
                            <p className="text-xs font-medium text-slate-800 mt-1.5 truncate">
                              Resident: {activeStay.resident.fullName}
                            </p>
                          ) : (
                            <div className="flex gap-1 mt-2">
                              {bed.status !== "VACANT" && (
                                <button
                                  onClick={() => handleBedStatusChange(bed.id, "VACANT")}
                                  className="text-[10px] px-2 py-0.5 rounded bg-white border border-slate-200 hover:bg-emerald-600 hover:text-white text-slate-700 flex items-center gap-1"
                                >
                                  <CheckCircle2 className="w-3 h-3" /> Mark Vacant
                                </button>
                              )}
                              {bed.status !== "CLEANING" && (
                                <button
                                  onClick={() => handleBedStatusChange(bed.id, "CLEANING")}
                                  className="text-[10px] px-2 py-0.5 rounded bg-white border border-slate-200 hover:bg-sky-600 hover:text-white text-slate-700 flex items-center gap-1"
                                >
                                  <Sparkles className="w-3 h-3" /> Cleaning
                                </button>
                              )}
                              {bed.status !== "MAINTENANCE" && (
                                <button
                                  onClick={() => handleBedStatusChange(bed.id, "MAINTENANCE")}
                                  className="text-[10px] px-2 py-0.5 rounded bg-white border border-slate-200 hover:bg-rose-600 hover:text-white text-slate-700 flex items-center gap-1"
                                >
                                  <Wrench className="w-3 h-3" /> Repair
                                </button>
                              )}
                            </div>
                          )}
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
    </AppShell>
  );
}
