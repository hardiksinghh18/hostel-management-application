"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { UserPlus, ShieldOff, ShieldCheck } from "lucide-react";

interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: "OWNER" | "ADMIN" | "ACCOUNTANT" | "MAINTENANCE";
  propertyId: string | null;
  isActive: boolean;
  scopedProperty: { id: string; name: string } | null;
}

interface PropertyOption {
  id: string;
  name: string;
}

export default function StaffPage() {
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [properties, setProperties] = useState<PropertyOption[]>([]);
  const [error, setError] = useState("");
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<"ADMIN" | "ACCOUNTANT" | "MAINTENANCE">("ADMIN");
  const [propertyId, setPropertyId] = useState("");
  const [password, setPassword] = useState("Password123!");

  async function loadData() {
    const [staffRes, propRes] = await Promise.all([
      fetch("/api/staff"),
      fetch("/api/properties"),
    ]);
    if (staffRes.ok) {
      const d = await staffRes.json();
      setStaff(d.staff);
    }
    if (propRes.ok) {
      const p = await propRes.json();
      setProperties(p.properties);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/staff", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        phone: phone || undefined,
        role,
        propertyId: propertyId || null,
        password,
      }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to add staff");
      return;
    }
    setShowForm(false);
    setName("");
    setEmail("");
    setPhone("");
    await loadData();
  }

  async function toggleActive(member: StaffMember) {
    setError("");
    const res = await fetch(`/api/staff/${member.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !member.isActive }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to update staff");
      return;
    }
    await loadData();
  }

  return (
    <AppShell>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Staff & Role-Based Access</h1>
          <p className="text-sm text-slate-500">
            Least-privilege staff accounts with property scoping and instant access revocation.
          </p>
        </div>
        <button
          onClick={() => setShowForm(!showForm)}
          className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg flex items-center gap-2"
        >
          <UserPlus className="w-4 h-4" />
          Invite Staff
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
          {error}
        </div>
      )}

      {showForm && (
        <form
          onSubmit={handleInvite}
          className="mb-6 bg-white p-5 rounded-xl border border-slate-200 grid grid-cols-1 md:grid-cols-3 gap-4"
        >
          <input
            required
            placeholder="Full Name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
          />
          <input
            required
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
          />
          <input
            placeholder="Phone"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
          />
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as typeof role)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
          >
            <option value="ADMIN">Admin / Warden</option>
            <option value="ACCOUNTANT">Accountant</option>
            <option value="MAINTENANCE">Maintenance Staff</option>
          </select>
          <select
            value={propertyId}
            onChange={(e) => setPropertyId(e.target.value)}
            className="px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
          >
            <option value="">All Properties (Org-wide)</option>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                Scope: {p.name}
              </option>
            ))}
          </select>
          <div className="flex gap-2">
            <input
              required
              type="text"
              placeholder="Initial Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-900"
            />
            <button
              type="submit"
              className="px-4 py-2 bg-indigo-600 text-white text-sm font-medium rounded-lg"
            >
              Create
            </button>
          </div>
        </form>
      )}

      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Name</th>
              <th className="px-4 py-3">Role</th>
              <th className="px-4 py-3">Scope</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {staff.map((m) => (
              <tr key={m.id} className="hover:bg-slate-50">
                <td className="px-4 py-3">
                  <p className="font-medium text-slate-900">{m.name}</p>
                  <p className="text-xs text-slate-500">{m.email}</p>
                </td>
                <td className="px-4 py-3">
                  <span className="px-2 py-0.5 rounded text-xs font-medium bg-indigo-50 text-indigo-700">
                    {m.role}
                  </span>
                </td>
                <td className="px-4 py-3 text-slate-600">
                  {m.scopedProperty ? m.scopedProperty.name : "All Properties"}
                </td>
                <td className="px-4 py-3">
                  {m.isActive ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                      <ShieldCheck className="w-3.5 h-3.5" /> Active
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-rose-700">
                      <ShieldOff className="w-3.5 h-3.5" /> Revoked
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  {m.role !== "OWNER" && (
                    <button
                      onClick={() => toggleActive(m)}
                      className={`text-xs font-medium px-2.5 py-1 rounded border ${
                        m.isActive
                          ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                          : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                      }`}
                    >
                      {m.isActive ? "Revoke Access" : "Restore"}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
