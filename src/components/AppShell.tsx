"use client";

import React, { useState } from "react";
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
  user: NavUser;
  orgName: string;
  orgMode: string;
  children: React.ReactNode;
}

export function AppShell({ user, orgName, orgMode, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.replace("/login");
    router.refresh();
  }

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
      label: "Audit Trail",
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
    <div className="min-h-screen bg-[#FAFAFA] flex flex-col md:flex-row">
      {/* Mobile Header */}
      <div className="md:hidden bg-white border-b border-zinc-200 px-4 py-3 flex items-center justify-between sticky top-0 z-20">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-zinc-950 flex items-center justify-center font-bold text-xs text-white">
            H
          </div>
          <span className="font-semibold text-sm text-zinc-900">{orgName}</span>
          <span className="text-[10px] font-semibold uppercase tracking-wider bg-zinc-100 text-zinc-700 px-2 py-0.5 rounded-full">
            {user.role}
          </span>
        </div>
        <button
          onClick={() => setMobileOpen(!mobileOpen)}
          aria-label="Toggle Menu"
          className="p-1.5 rounded-lg text-zinc-600 hover:bg-zinc-100"
        >
          {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </div>

      {/* Persistent Minimalist Sidebar */}
      <aside
        className={`${
          mobileOpen ? "block" : "hidden"
        } md:flex md:w-64 md:flex-col bg-white border-r border-zinc-200/80 shrink-0 md:sticky md:top-0 md:h-screen`}
      >
        <div className="p-5 border-b border-zinc-100 hidden md:block">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-zinc-950 flex items-center justify-center font-bold text-sm text-white shadow-xs">
              H
            </div>
            <div className="min-w-0">
              <p className="font-semibold text-sm text-zinc-950 truncate">{orgName}</p>
              <p className="text-[10px] text-zinc-500 uppercase tracking-wider font-medium">
                {orgMode.replace("_", " ") || "HostelOps"}
              </p>
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-0.5 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all ${
                  active
                    ? "bg-zinc-950 text-white shadow-xs"
                    : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950"
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-white" : "text-zinc-400"}`} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-zinc-100 bg-zinc-50/50">
          <div className="mb-3">
            <p className="text-sm font-medium text-zinc-900 truncate">{user.name}</p>
            <p className="text-xs text-zinc-500 truncate">{user.email}</p>
            <span className="inline-block mt-1.5 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-zinc-200/70 text-zinc-800">
              {user.role}
            </span>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-zinc-700 hover:text-zinc-950 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg transition-colors shadow-2xs"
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
