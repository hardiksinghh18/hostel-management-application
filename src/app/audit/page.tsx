"use client";

import React, { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";

interface AuditEntry {
  id: string;
  action: string;
  entityType: string;
  entityId: string;
  metadata: Record<string, unknown>;
  createdAt: string;
  actor: { name: string; email: string; role: string } | null;
}

export default function AuditPage() {
  const [logs, setLogs] = useState<AuditEntry[]>([]);

  useEffect(() => {
    fetch("/api/audit")
      .then((r) => r.json())
      .then((d) => {
        if (d.logs) setLogs(d.logs);
      });
  }, []);

  return (
    <AppShell>
      <div className="mb-6">
        <h1 className="text-2xl font-bold text-slate-900">Audit Trail</h1>
        <p className="text-sm text-slate-500">
          Immutable log of sensitive allocations, financial postings, role changes, and settlements.
        </p>
      </div>

      <div className="bg-white rounded-xl border border-slate-200 overflow-x-auto shadow-sm">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 text-slate-600 text-xs uppercase border-b border-slate-200">
            <tr>
              <th className="px-4 py-3">Timestamp</th>
              <th className="px-4 py-3">Actor</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">Entity</th>
              <th className="px-4 py-3">Metadata</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {logs.map((l) => (
              <tr key={l.id} className="hover:bg-slate-50">
                <td className="px-4 py-3 text-xs text-slate-500 whitespace-nowrap">
                  {new Date(l.createdAt).toLocaleString("en-IN")}
                </td>
                <td className="px-4 py-3">
                  {l.actor ? (
                    <div>
                      <p className="font-medium text-slate-900">{l.actor.name}</p>
                      <p className="text-[11px] text-slate-500">{l.actor.role}</p>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-400">System</span>
                  )}
                </td>
                <td className="px-4 py-3 font-mono text-xs font-semibold text-indigo-700">
                  {l.action}
                </td>
                <td className="px-4 py-3 text-xs text-slate-700">
                  {l.entityType} ({l.entityId.slice(0, 8)}…)
                </td>
                <td className="px-4 py-3 text-xs font-mono text-slate-500 max-w-xs truncate">
                  {JSON.stringify(l.metadata)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
