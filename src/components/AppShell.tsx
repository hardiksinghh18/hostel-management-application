"use client";

import React, { createContext, useContext, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LoadingButton } from "@/components/LoadingButton";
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
  PanelLeftClose,
  PanelLeftOpen,
  DoorOpen,
  Utensils,
  ClipboardCheck,
  HeartHandshake,
  BarChart3,
  CalendarClock,
} from "lucide-react";

import type { UserRole } from "@prisma/client";

export interface NavUser {
  userId: string;
  organizationId: string;
  propertyId: string | null;
  role: UserRole;
  email: string;
  name: string;
}

interface AppShellProps {
  user: NavUser;
  orgName: string;
  orgMode: string;
  children: React.ReactNode;
}

const UserContext = createContext<NavUser | null>(null);

export function useCurrentUser(): NavUser | null {
  return useContext(UserContext);
}

export function AppShell({ user, orgName, orgMode, children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  async function handleLogout() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.replace("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  const navItems = [
    {
      href: "/portal",
      label: "Resident Portal",
      icon: Home,
      roles: ["RESIDENT"],
    },
    {
      href: "/guardian",
      label: "Guardian Portal",
      icon: HeartHandshake,
      roles: ["GUARDIAN"],
    },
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
      href: "/supervision",
      label: "Gate & Supervision",
      icon: DoorOpen,
      roles: ["OWNER", "ADMIN", "WARDEN", "SECURITY", "SAFEGUARDING"],
    },
    {
      href: "/facilities",
      label: "Facilities & Mess",
      icon: Utensils,
      roles: ["OWNER", "ADMIN", "ACCOUNTANT", "MAINTENANCE", "MESS_STAFF", "HOUSEKEEPING"],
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
      href: "/governance",
      label: "Governance & Leads",
      icon: ClipboardCheck,
      roles: ["OWNER", "ADMIN", "ACCOUNTANT", "SAFEGUARDING"],
    },
    {
      href: "/analytics",
      label: "Analytics & Reports",
      icon: BarChart3,
      roles: ["OWNER", "ADMIN", "ACCOUNTANT", "WARDEN"],
    },
    {
      href: "/community",
      label: "Amenities & Community",
      icon: CalendarClock,
      roles: ["OWNER", "ADMIN", "WARDEN", "RESIDENT"],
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
  ].filter((item) => item.roles.includes(user.role));

  return (
    <div className="min-h-screen bg-[#FAFAFA] flex flex-col md:flex-row">
      {/* Mobile Header */}
      <div className="md:hidden bg-white border-b border-zinc-200 px-4 py-3 flex items-center justify-between sticky top-0 z-30">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-zinc-950 flex items-center justify-center font-bold text-xs text-white shrink-0">
            H
          </div>
          <span className="font-semibold text-sm text-zinc-900 truncate">{orgName}</span>
          <span className="text-[10px] font-semibold uppercase tracking-wider bg-zinc-100 text-zinc-700 px-2 py-0.5 rounded-full shrink-0">
            {user.role}
          </span>
        </div>
        <button
          onClick={() => setMobileOpen(true)}
          aria-label="Open Menu"
          className="p-1.5 rounded-lg text-zinc-600 hover:bg-zinc-100 transition"
        >
          <Menu className="w-5 h-5" />
        </button>
      </div>

      {/* Mobile Backdrop */}
      <div
        onClick={() => setMobileOpen(false)}
        aria-hidden="true"
        className={`fixed inset-0 z-40 bg-zinc-950/35 backdrop-blur-[1px] transition-opacity duration-300 md:hidden ${
          mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
      />

      {/* Persistent Animated Sidebar (Slide-over from right on mobile, collapsible left sidebar on desktop) */}
      <aside
        className={`fixed inset-y-0 right-0 z-50 flex flex-col bg-white border-l border-zinc-200/80 shrink-0 w-64 transform transition-all duration-300 ease-in-out md:sticky md:top-0 md:left-0 md:right-auto md:h-screen md:border-l-0 md:border-r md:translate-x-0 ${
          mobileOpen ? "translate-x-0 shadow-xl" : "translate-x-full shadow-none"
        } ${collapsed ? "md:w-[72px]" : "md:w-64"}`}
      >
        {/* Sidebar Header */}
        <div className="p-4 border-b border-zinc-100 flex items-center justify-between gap-2 h-16">
          <div className={`flex items-center gap-2.5 min-w-0 ${collapsed ? "md:justify-center md:w-full" : ""}`}>
            <div className="w-8 h-8 rounded-lg bg-zinc-950 flex items-center justify-center font-bold text-sm text-white shadow-xs shrink-0">
              H
            </div>
            {!collapsed && (
              <div className="min-w-0 transition-opacity duration-200">
                <p className="font-semibold text-sm text-zinc-950 truncate">{orgName}</p>
                <p className="text-[10px] text-zinc-500 uppercase tracking-wider font-medium truncate">
                  {orgMode.replace("_", " ") || "HostelOps"}
                </p>
              </div>
            )}
          </div>

          {/* Mobile close button */}
          <button
            onClick={() => setMobileOpen(false)}
            aria-label="Close Menu"
            className="md:hidden p-1.5 rounded-lg text-zinc-500 hover:bg-zinc-100"
          >
            <X className="w-4 h-4" />
          </button>

          {/* Desktop collapse/expand button */}
          {!collapsed && (
            <button
              onClick={() => setCollapsed(true)}
              title="Collapse sidebar"
              aria-label="Collapse sidebar"
              className="hidden md:flex p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 transition"
            >
              <PanelLeftClose className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Desktop expand button when collapsed */}
        {collapsed && (
          <div className="hidden md:flex justify-center pt-2">
            <button
              onClick={() => setCollapsed(false)}
              title="Expand sidebar"
              aria-label="Expand sidebar"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 hover:bg-zinc-100 transition"
            >
              <PanelLeftOpen className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                onClick={() => setMobileOpen(false)}
                className={`flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all duration-150 ${
                  collapsed ? "md:justify-center md:px-2" : ""
                } ${
                  active
                    ? "bg-zinc-950 text-white shadow-xs"
                    : "text-zinc-600 hover:bg-zinc-100/80 hover:text-zinc-950"
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? "text-white" : "text-zinc-400"}`} />
                <span
                  className={`whitespace-nowrap transition-opacity duration-200 ${
                    collapsed ? "md:hidden" : "block"
                  }`}
                >
                  {item.label}
                </span>
              </Link>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="p-3 border-t border-zinc-100 bg-zinc-50/50">
          {!collapsed && (
            <div className="mb-3 px-1">
              <p className="text-sm font-medium text-zinc-900 truncate">{user.name}</p>
              <p className="text-xs text-zinc-500 truncate">{user.email}</p>
              <span className="inline-block mt-1.5 text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full bg-zinc-200/70 text-zinc-800">
                {user.role}
              </span>
            </div>
          )}
          <LoadingButton
            loading={signingOut}
            loadingText={collapsed ? undefined : "Signing out..."}
            onClick={handleLogout}
            title={collapsed ? "Sign Out" : undefined}
            className={`w-full px-3 py-2 text-xs font-medium text-zinc-700 hover:text-zinc-950 bg-white border border-zinc-200 hover:bg-zinc-50 rounded-lg shadow-2xs ${
              collapsed ? "md:px-2" : ""
            }`}
          >
            {!signingOut && <LogOut className="w-3.5 h-3.5 shrink-0" />}
            <span className={collapsed ? "md:hidden" : "inline"}>Sign Out</span>
          </LoadingButton>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 min-w-0 p-4 md:p-8 max-w-7xl mx-auto w-full">
        <UserContext.Provider value={user}>{children}</UserContext.Provider>
      </main>
    </div>
  );
}
