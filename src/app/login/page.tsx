"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Building2, Lock, Mail, User, Phone, ArrowRight, Loader2, Eye, EyeOff } from "lucide-react";
import { FormField, inputTone } from "@/components/FormField";
import {
  loginFormSchema,
  registerFormSchema,
  validateWithZod,
  type FieldErrors,
} from "@/lib/validations";

function getLandingRoute(role: string): string {
  if (role === "RESIDENT") return "/portal";
  if (role === "GUARDIAN") return "/guardian";
  if (role === "WARDEN" || role === "SECURITY") return "/supervision";
  if (role === "MESS_STAFF" || role === "HOUSEKEEPING") return "/facilities";
  return "/dashboard";
}

const DEMO_ACCOUNTS = [
  { label: "Owner", email: "owner@sunrisehostels.in", role: "OWNER" },
  { label: "Admin", email: "admin@sunrisehostels.in", role: "ADMIN" },
  { label: "Warden", email: "warden@sunrisehostels.in", role: "WARDEN" },
  { label: "Security", email: "security@sunrisehostels.in", role: "SECURITY" },
  { label: "Accountant", email: "accounts@sunrisehostels.in", role: "ACCOUNTANT" },
  { label: "Maintenance", email: "maintenance@sunrisehostels.in", role: "MAINTENANCE" },
  { label: "Resident", email: "aarav.sharma@student.in", role: "RESIDENT" },
  { label: "Guardian", email: "guardian@sunrisehostels.in", role: "GUARDIAN" },
];

export default function LoginPage() {
  const router = useRouter();
  const [tab, setTab] = useState<"login" | "register">("login");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [orgName, setOrgName] = useState("");
  const [mode, setMode] = useState<"PG" | "PRIVATE_HOSTEL" | "COLLEGE" | "CO_LIVING">(
    "PRIVATE_HOSTEL"
  );
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  function clearField(key: string) {
    if (fieldErrors[key]) {
      setFieldErrors((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  }

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = validateWithZod(loginFormSchema, { email, password });
    if (!parsed.success) {
      setFieldErrors(parsed.fieldErrors);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Login failed");
        return;
      }
      router.push(getLandingRoute(data.user.role));
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRegister(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const parsed = validateWithZod(registerFormSchema, {
      organizationName: orgName,
      mode,
      name,
      email,
      phone,
      password,
    });
    if (!parsed.success) {
      setFieldErrors(parsed.fieldErrors);
      return;
    }
    setFieldErrors({});
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...parsed.data,
          phone: parsed.data.phone || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Registration failed");
        return;
      }
      router.push("/properties");
      router.refresh();
    } catch {
      setError("Network error. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function quickDemoLogin(demoEmail: string) {
    setError("");
    setFieldErrors({});
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: demoEmail, password: "Password123!" }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || "Demo account not seeded yet.");
        return;
      }
      router.push(getLandingRoute(data.user.role));
      router.refresh();
    } catch {
      setError("Network error.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#FAFAFA] flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-2xl border border-zinc-200/90 shadow-sm overflow-hidden">
        <div className="px-6 pt-6 pb-5 border-b border-zinc-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-zinc-950 text-white flex items-center justify-center shadow-xs">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-semibold text-zinc-950 tracking-tight">HostelOps</h1>
              <p className="text-zinc-500 text-xs">
                Residential Accommodation & Financial Ledger
              </p>
            </div>
          </div>
        </div>

        <div className="p-6">
          <div className="flex rounded-lg bg-zinc-100 p-1 mb-5">
            <button
              type="button"
              onClick={() => {
                setTab("login");
                setError("");
                setFieldErrors({});
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition ${
                tab === "login"
                  ? "bg-white text-zinc-950 shadow-2xs"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("register");
                setError("");
                setFieldErrors({});
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition ${
                tab === "register"
                  ? "bg-white text-zinc-950 shadow-2xs"
                  : "text-zinc-600 hover:text-zinc-900"
              }`}
            >
              Register Hostel
            </button>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs">
              {error}
            </div>
          )}

          {tab === "login" ? (
            <form noValidate onSubmit={handleLogin} className="space-y-4">
              <FormField label="Email" required error={fieldErrors.email}>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      clearField("email");
                    }}
                    placeholder="owner@hostel.in"
                    className={`w-full pl-9 pr-3 py-2 text-sm border rounded-lg text-zinc-900 ${inputTone(
                      fieldErrors.email
                    )}`}
                  />
                </div>
              </FormField>

              <FormField label="Password" required error={fieldErrors.password}>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearField("password");
                    }}
                    placeholder="••••••••"
                    className={`w-full pl-9 pr-10 py-2 text-sm border rounded-lg text-zinc-900 ${inputTone(
                      fieldErrors.password
                    )}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-2 p-0.5 text-zinc-400 hover:text-zinc-700 transition"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </FormField>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg flex items-center justify-center gap-2 transition"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {loading ? "Signing in..." : "Sign In"}
                {!loading && <ArrowRight className="w-4 h-4" />}
              </button>

              <div className="pt-4 border-t border-zinc-100">
                <p className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider mb-2.5">
                  Quick Demo Login (Password: Password123!)
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {DEMO_ACCOUNTS.map((acc) => (
                    <button
                      key={acc.email}
                      type="button"
                      disabled={loading}
                      onClick={() => quickDemoLogin(acc.email)}
                      className="text-left px-3 py-2 rounded-lg border border-zinc-200 hover:border-zinc-400 hover:bg-zinc-50 transition"
                    >
                      <span className="block text-xs font-medium text-zinc-900">{acc.label}</span>
                      <span className="block text-[10px] text-zinc-500 truncate">{acc.role}</span>
                    </button>
                  ))}
                </div>
              </div>
            </form>
          ) : (
            <form noValidate onSubmit={handleRegister} className="space-y-3">
              <FormField label="Organization / Hostel Name" required error={fieldErrors.organizationName}>
                <input
                  type="text"
                  value={orgName}
                  onChange={(e) => {
                    setOrgName(e.target.value);
                    clearField("organizationName");
                  }}
                  placeholder="Sunrise PG & Hostels"
                  className={`w-full px-3 py-2 text-sm border rounded-lg text-zinc-900 ${inputTone(
                    fieldErrors.organizationName
                  )}`}
                />
              </FormField>

              <FormField label="Accommodation Mode" required error={fieldErrors.mode}>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as typeof mode)}
                  className={`w-full px-3 py-2 text-sm border rounded-lg text-zinc-900 ${inputTone(
                    fieldErrors.mode
                  )}`}
                >
                  <option value="PRIVATE_HOSTEL">Private Hostel</option>
                  <option value="PG">PG (Paying Guest)</option>
                  <option value="CO_LIVING">Co-living Portfolio</option>
                  <option value="COLLEGE">College / Campus</option>
                </select>
              </FormField>

              <div className="grid grid-cols-2 gap-3">
                <FormField label="Your Name" required error={fieldErrors.name}>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={name}
                      onChange={(e) => {
                        setName(e.target.value);
                        clearField("name");
                      }}
                      placeholder="Hardik Singh"
                      className={`w-full pl-8 pr-2 py-2 text-sm border rounded-lg text-zinc-900 ${inputTone(
                        fieldErrors.name
                      )}`}
                    />
                  </div>
                </FormField>
                <FormField label="Phone" error={fieldErrors.phone}>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-2.5" />
                    <input
                      type="text"
                      value={phone}
                      onChange={(e) => {
                        setPhone(e.target.value);
                        clearField("phone");
                      }}
                      placeholder="9876543210"
                      className={`w-full pl-8 pr-2 py-2 text-sm border rounded-lg text-zinc-900 ${inputTone(
                        fieldErrors.phone
                      )}`}
                    />
                  </div>
                </FormField>
              </div>

              <FormField label="Email" required error={fieldErrors.email}>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => {
                    setEmail(e.target.value);
                    clearField("email");
                  }}
                  placeholder="owner@sunrisehostels.in"
                  className={`w-full px-3 py-2 text-sm border rounded-lg text-zinc-900 ${inputTone(
                    fieldErrors.email
                  )}`}
                />
              </FormField>

              <FormField label="Password" required error={fieldErrors.password}>
                <div className="relative">
                  <input
                    type={showPassword ? "text" : "password"}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      clearField("password");
                    }}
                    placeholder="Min 6 characters"
                    className={`w-full pl-3 pr-10 py-2 text-sm border rounded-lg text-zinc-900 ${inputTone(
                      fieldErrors.password
                    )}`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-2 p-0.5 text-zinc-400 hover:text-zinc-700 transition"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </FormField>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 bg-zinc-950 hover:bg-zinc-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg flex items-center justify-center gap-2 transition"
              >
                {loading && <Loader2 className="w-4 h-4 animate-spin" />}
                {loading ? "Creating Organization..." : "Create Organization & Start"}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
