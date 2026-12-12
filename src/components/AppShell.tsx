"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  Building2,
  LayoutDashboard,
  Users,
  ReceiptIndianRupee,
  Wrench,
  UserCog,
  LogOut,
  ShieldCheck,
  Home,
  Menu,
  X,
} from "lucide-react";

export interface NavUser {
  userId: string;
  organizationId: string;
  propertyId: string | null;
  role: "OWNER" | "ADMIN" | "ACCOUNTANT" | "MAINTENANCE" | "RESIDENT";
  email: string;
  name: string;
}

interface AppShellProps {
  children: React.ReactNode;
}

export function AppShell({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [user, setUser] = useState<NavUser | null>(null);
  const [orgName, setOrgName] = useState<string>("HostelOps");
  const [orgMode, setOrgMode] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    fetch("/api/auth/me")
      .then(async (res) => {
        if (!res.ok) {
          router.replace("/login");
          return;
        }
        const data = await res.json();
        setUser(data.user);
        if (data.organization) {
          setOrgName(data.organization.name);
          setOrgMode(data.organization.mode);
        }
      })
      .catch(() => router.replace("/login"))
      .finally(() => setLoading(false));
  }, [router]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 text-slate-500 text-sm">
        Loading workspace...
      </div>
    );
  }

  if (!user) return null;

  const navItems = [
    {
      href: "/dashboard",
      label: "Command Center",
      icon: LayoutDashboard,
      roles: ["OWNER", "ADMIN", "ACCOUNTANT", "MAINTENANCE"],
    },
    {
      href: "/properties",
      label: "Properties & Beds",
      icon: Building2,
      roles: ["OWNER", "ADMIN", "ACCOUNTANT", "MAINTENANCE"],
    },
    {
      href: "/residents",
      label: "Residents & Stays",
      icon: Users,
      roles: ["OWNER", "ADMIN"],
    },
    {
      href: "/billing",
      label: "Billing & Ledger",
      icon: ReceiptIndianRupee,
      roles: ["OWNER", "ADMIN", "ACCOUNTANT"],
    },
    {
      href: "/maintenance",
      label: "Maintenance",
      icon: Wrench,
      roles: ["OWNER", "ADMIN", "MAINTENANCE"],
    },
    {
      href: "/staff",
      label: "Staff & Access",
      icon: UserCog,
      roles: ["OWNER", "ADMIN"],
    },
    {
      href: "/audit",
      label: "Audit Logs",
      icon: ShieldCheck,
      roles: ["OWNER", "ADMIN"],
    },
    {
      href: "/portal",
      label: "Resident Portal",
      icon: Home,
      roles: ["RESIDENT"],
    },
  ].filter((item) => item.roles.includes(user.role));

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col md:flex-row">
      {/* Mobile Header */}
      <div className="md:hidden bg-slate-900 text-white px-4 py-3 flex items-center justify-between">
        <div>
          <span className="font-semibold text-base">{orgName}</span>
          <span className="ml-2 text-xs bg-indigo-500/20 text-indigo-200 px-2 py-0.5 rounded">
            {user.role}
          </span>
        </div>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle Menu"
          className="p-1.5 rounded hover:bg-slate-800"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Sidebar */}
      <aside
        className={`${
          mobileOpen ? "block" : "hidden"
        } md:flex md:w-64 md:flex-col bg-slate-900 text-slate-100 shrink-0`}
      >
        <div className="p-5 border-b border-slate-800 hidden md:block">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-lg bg-indigo-600 flex items-center justify-center font-bold text-white">
              H
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-sm truncate">{orgName}</p>
              <p className="text-[11px] text-slate-400 uppercase tracking-wider">
                {orgMode.replace("_", " ") || "HostelOps"}
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? "bg-indigo-600 text-white"
                    : "text-slate-300 hover:bg-slate-800 hover:text-white"
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800">
          <div className="mb-3">
            <p className="text-sm font-medium text-white truncate">{user.name}</p>
            <p className="text-xs text-slate-400 truncate">{user.email}</p>
            <span className="inline-block mt-1.5 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded bg-slate-800 text-indigo-300 border border-slate-700">
              {user.role}
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:text-white bg-slate-800 hover:bg-slate-700 rounded-lg transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 md:p-8 max-w-7xl mx-auto w-full">
        {children}
      </main>
    </div>
  );
}
