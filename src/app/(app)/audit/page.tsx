"use client";

import React, { useEffect, useState } from "react";
import { TableSkeleton } from "@/components/Skeleton";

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
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/audit")
      .then((r) => r.json())
      .then((d) => {
        if (d.logs) setLogs(d.logs);
      })
      .finally(() => setLoading(false));
  }, []);

  return (
    <>
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-zinc-950">Audit Trail</h1>
        <p className="text-sm text-zinc-500">
          Immutable log of sensitive allocations, financial postings, role changes, and settlements.
        </p>
      </div>

      {loading ? (
        <TableSkeleton rows={6} cols={5} />
      ) : (
        <div className="bg-white rounded-xl border border-zinc-200/80 overflow-x-auto shadow-xs">
          <table className="w-full text-sm text-left">
            <thead className="bg-zinc-50/80 text-zinc-500 text-[11px] font-semibold uppercase tracking-wider border-b border-zinc-200/80">
              <tr>
                <th className="px-4 py-3">Timestamp</th>
                <th className="px-4 py-3">Actor</th>
                <th className="px-4 py-3">Action</th>
                <th className="px-4 py-3">Entity</th>
                <th className="px-4 py-3">Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {logs.map((l) => (
                <tr key={l.id} className="hover:bg-zinc-50/70">
                  <td className="px-4 py-3 text-xs text-zinc-500 whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString("en-IN")}
                  </td>
                  <td className="px-4 py-3">
                    {l.actor ? (
                      <div>
                        <p className="font-medium text-zinc-900">{l.actor.name}</p>
                        <p className="text-[11px] text-zinc-500">{l.actor.role}</p>
                      </div>
                    ) : (
                      <span className="text-xs text-zinc-400">System</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs font-semibold text-zinc-900">
                    {l.action}
                  </td>
                  <td className="px-4 py-3 text-xs text-zinc-700">
                    {l.entityType} ({l.entityId.slice(0, 8)}…)
                  </td>
                  <td className="px-4 py-3 text-xs font-mono text-zinc-500 max-w-xs truncate">
                    {JSON.stringify(l.metadata)}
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
