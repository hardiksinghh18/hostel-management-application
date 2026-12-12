"use client";

import React, { useEffect, useState } from "react";
import { TableSkeleton } from "@/components/Skeleton";
import { Plus, Wrench } from "lucide-react";

interface TicketItem {
  id: string;
  title: string;
  description: string;
  category: string;
  priority: "LOW" | "MEDIUM" | "HIGH" | "EMERGENCY";
  status: "OPEN" | "IN_PROGRESS" | "RESOLVED" | "REOPENED";
  resolutionNotes: string | null;
  property: { id: string; name: string };
  room: { roomNumber: string } | null;
  resident: { fullName: string } | null;
  assignedTo: { id: string; name: string } | null;
  createdAt: string;
}

export default function MaintenancePage() {
  const [tickets, setTickets] = useState<TicketItem[]>([]);
  const [properties, setProperties] = useState<{ id: string; name: string }[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [error, setError] = useState("");

  const [propertyId, setPropertyId] = useState("");
  const [title, setTitle] = useState("");
  const [category, setCategory] = useState("Plumbing");
  const [priority, setPriority] = useState<"LOW" | "MEDIUM" | "HIGH" | "EMERGENCY">("MEDIUM");
  const [description, setDescription] = useState("");

  async function loadData() {
    try {
      const [tRes, pRes] = await Promise.all([fetch("/api/tickets"), fetch("/api/properties")]);
      if (tRes.ok) setTickets((await tRes.json()).tickets);
      if (pRes.ok) {
        const p = await pRes.json();
        setProperties(p.properties);
        if (p.properties.length > 0 && !propertyId) setPropertyId(p.properties[0].id);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/tickets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ propertyId, title, category, priority, description }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to create ticket");
      return;
    }
    setShowForm(false);
    setTitle("");
    setDescription("");
    await loadData();
  }

  async function updateStatus(id: string, status: TicketItem["status"]) {
    const res = await fetch(`/api/tickets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    if (res.ok) await loadData();
  }

  return (
    <>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Maintenance & Complaints
          </h1>
          <p className="text-sm text-zinc-500">
            Track repair requests, emergency routing, and resolution timelines.
          </p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg flex items-center gap-1.5 shadow-2xs"
        >
          <Plus className="w-4 h-4" /> New Ticket
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleCreate}
          className="mb-6 bg-white p-5 rounded-xl border border-zinc-200 shadow-xs space-y-3"
        >
          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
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
              placeholder="Issue Title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            />
            <input
              required
              placeholder="Category (Plumbing, Electrical, Wi-Fi)"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            />
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as typeof priority)}
              className="px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
            >
              <option value="LOW">Low</option>
              <option value="MEDIUM">Medium</option>
              <option value="HIGH">High</option>
              <option value="EMERGENCY">Emergency</option>
            </select>
          </div>
          <textarea
            required
            rows={2}
            placeholder="Describe the issue..."
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
          />
          <button
            type="submit"
            className="px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg"
          >
            Submit Ticket
          </button>
        </form>
      )}

      {loading ? (
        <TableSkeleton rows={4} cols={4} />
      ) : (
        <div className="space-y-3">
          {tickets.length === 0 ? (
            <div className="bg-white rounded-xl border border-zinc-200 p-8 text-center text-zinc-500 text-sm">
              <Wrench className="w-8 h-8 text-zinc-300 mx-auto mb-2" />
              No maintenance tickets yet.
            </div>
          ) : (
            tickets.map((t) => (
              <div
                key={t.id}
                className="bg-white p-4 rounded-xl border border-zinc-200/80 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span
                      className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded-full ${
                        t.priority === "EMERGENCY"
                          ? "bg-rose-100 text-rose-800"
                          : t.priority === "HIGH"
                          ? "bg-amber-100 text-amber-800"
                          : "bg-zinc-100 text-zinc-700"
                      }`}
                    >
                      {t.priority}
                    </span>
                    <span className="text-xs font-medium text-zinc-700">{t.category}</span>
                    <span className="text-xs text-zinc-400">• {t.property.name}</span>
                    {t.room && (
                      <span className="text-xs text-zinc-400">• Room {t.room.roomNumber}</span>
                    )}
                  </div>
                  <h3 className="font-semibold text-sm text-zinc-950">{t.title}</h3>
                  <p className="text-xs text-zinc-600 mt-0.5">{t.description}</p>
                  {t.resident && (
                    <p className="text-[11px] text-zinc-400 mt-1">
                      Reported by {t.resident.fullName}
                    </p>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span
                    className={`text-[11px] font-semibold px-2.5 py-1 rounded-full ${
                      t.status === "RESOLVED"
                        ? "bg-emerald-50 text-emerald-700"
                        : t.status === "IN_PROGRESS"
                        ? "bg-amber-50 text-amber-700"
                        : "bg-rose-50 text-rose-700"
                    }`}
                  >
                    {t.status}
                  </span>
                  {t.status !== "IN_PROGRESS" && t.status !== "RESOLVED" && (
                    <button
                      onClick={() => updateStatus(t.id, "IN_PROGRESS")}
                      className="text-xs px-2.5 py-1 rounded-md border border-zinc-200 hover:bg-zinc-50 text-zinc-700"
                    >
                      Start Work
                    </button>
                  )}
                  {t.status !== "RESOLVED" && (
                    <button
                      onClick={() => updateStatus(t.id, "RESOLVED")}
                      className="text-xs px-2.5 py-1 rounded-md bg-emerald-600 text-white hover:bg-emerald-700"
                    >
                      Resolve
                    </button>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}
    </>
  );
}
