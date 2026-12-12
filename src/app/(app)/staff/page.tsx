"use client";

import React, { useEffect, useState } from "react";
import { TableSkeleton } from "@/components/Skeleton";
import { FormField, inputTone } from "@/components/FormField";
import { Modal } from "@/components/Modal";
import { LoadingButton } from "@/components/LoadingButton";
import { staffInviteFormSchema, validateWithZod, type FieldErrors } from "@/lib/validations";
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [busyStaffId, setBusyStaffId] = useState<string | null>(null);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [role, setRole] = useState<"ADMIN" | "ACCOUNTANT" | "MAINTENANCE">("ADMIN");
  const [propertyId, setPropertyId] = useState("");
  const [password, setPassword] = useState("Password123!");

  async function loadData() {
    try {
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
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, []);

  async function handleInvite(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = validateWithZod(staffInviteFormSchema, {
      name,
      email,
      phone,
      role,
      propertyId,
      password,
    });
    if (!parsed.success) {
      setFieldErrors(parsed.fieldErrors);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await fetch("/api/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: parsed.data.name,
          email: parsed.data.email,
          phone: parsed.data.phone || undefined,
          role: parsed.data.role,
          propertyId: parsed.data.propertyId || null,
          password: parsed.data.password,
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
    } finally {
      setSubmitting(false);
    }
  }

  async function toggleActive(member: StaffMember) {
    setError("");
    setBusyStaffId(member.id);
    try {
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
    } finally {
      setBusyStaffId(null);
    }
  }

  return (
    <>
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">
            Staff & Role-Based Access
          </h1>
          <p className="text-sm text-zinc-500">
            Least-privilege staff accounts with property scoping and instant access revocation.
          </p>
        </div>
        <button
          onClick={() => {
            setShowForm(!showForm);
            setFieldErrors({});
          }}
          className="px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-white text-sm font-medium rounded-lg flex items-center gap-2 shadow-2xs"
        >
          <UserPlus className="w-4 h-4" />
          Invite Staff
        </button>
      </div>

      {error && (
        <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {error}
        </div>
      )}

      <Modal
        open={showForm}
        onClose={() => setShowForm(false)}
        title="Invite Staff Member"
        description="Assign least-privilege role and optional property scope."
        maxWidthClass="max-w-lg"
      >
        <form noValidate onSubmit={handleInvite} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 items-start">
            <FormField label="Full Name" required error={fieldErrors.name}>
              <input
                placeholder="Staff name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(fieldErrors.name)}`}
              />
            </FormField>
            <FormField label="Email" required error={fieldErrors.email}>
              <input
                type="email"
                placeholder="staff@hostel.in"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(fieldErrors.email)}`}
              />
            </FormField>
            <FormField label="Phone" error={fieldErrors.phone}>
              <input
                placeholder="9876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(fieldErrors.phone)}`}
              />
            </FormField>
            <FormField label="Role" required error={fieldErrors.role}>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as typeof role)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(fieldErrors.role)}`}
              >
                <option value="ADMIN">Admin / Warden</option>
                <option value="ACCOUNTANT">Accountant</option>
                <option value="MAINTENANCE">Maintenance Staff</option>
              </select>
            </FormField>
            <FormField label="Property Scope">
              <select
                value={propertyId}
                onChange={(e) => setPropertyId(e.target.value)}
                className="w-full px-3 py-2 border border-zinc-300 rounded-lg text-sm text-zinc-900"
              >
                <option value="">All Properties (Org-wide)</option>
                {properties.map((p) => (
                  <option key={p.id} value={p.id}>
                    Scope: {p.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField label="Initial Password" required error={fieldErrors.password}>
              <input
                type="text"
                placeholder="Min 6 chars"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`w-full px-3 py-2 border rounded-lg text-sm text-zinc-900 ${inputTone(fieldErrors.password)}`}
              />
            </FormField>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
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
              Create Staff Account
            </LoadingButton>
          </div>
        </form>
      </Modal>

      {loading ? (
        <TableSkeleton rows={4} cols={5} />
      ) : (
        <div className="bg-white rounded-xl border border-zinc-200/80 overflow-hidden shadow-xs">
          <table className="w-full text-sm text-left">
            <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider border-b border-zinc-200/80">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Role</th>
                <th className="px-4 py-3">Scope</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {staff.map((m) => (
                <tr key={m.id} className="hover:bg-zinc-50/70">
                  <td className="px-4 py-3.5">
                    <p className="font-medium text-zinc-900">{m.name}</p>
                    <p className="text-xs text-zinc-500">{m.email}</p>
                  </td>
                  <td className="px-4 py-3.5">
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-zinc-100 text-zinc-800">
                      {m.role}
                    </span>
                  </td>
                  <td className="px-4 py-3.5 text-zinc-600">
                    {m.scopedProperty ? m.scopedProperty.name : "All Properties"}
                  </td>
                  <td className="px-4 py-3.5">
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
                  <td className="px-4 py-3.5 text-right">
                    {m.role !== "OWNER" && (
                      <LoadingButton
                        loading={busyStaffId === m.id}
                        onClick={() => toggleActive(m)}
                        className={`text-xs font-medium px-2.5 py-1 rounded-md border ${
                          m.isActive
                            ? "border-rose-200 text-rose-700 hover:bg-rose-50"
                            : "border-emerald-200 text-emerald-700 hover:bg-emerald-50"
                        }`}
                      >
                        {m.isActive ? "Revoke Access" : "Restore"}
                      </LoadingButton>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
