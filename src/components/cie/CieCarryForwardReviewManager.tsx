"use client";

import { useCallback, useEffect, useState } from "react";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";

type PendingRow = {
  id: string;
  previousCentreNumber: string;
  previousCandidateNumber: string;
  sourceType: "INTERNAL" | "EXTERNAL";
  verificationStatus: string;
  cieEntryAssignment: {
    syllabusCode: string;
    optionCode: string;
    candidate: {
      englishName: string;
      studentNumber: string | null;
      grade: string | null;
      className: string | null;
    };
    subject: { code: string; name: string };
    registrationWindow: { id: string; title: string };
  };
};

export function CieCarryForwardReviewManager() {
  const [pending, setPending] = useState<PendingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [actingId, setActingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/cie/carry-forward?pending=1");
      const data = (await res.json()) as { pending?: PendingRow[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Failed to load carry-forward reviews");
      setPending(data.pending ?? []);
    } catch (err) {
      setPending([]);
      setError(err instanceof Error ? err.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(recordId: string, approve: boolean) {
    let remarks: string | undefined;
    if (!approve) {
      remarks = window.prompt("Rejection remarks") ?? undefined;
      if (!remarks?.trim()) return;
    }
    setActingId(recordId);
    setError(null);
    try {
      const res = await fetch("/api/cie/carry-forward", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ recordId, approve, remarks }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Review failed");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Review failed");
    } finally {
      setActingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="CIE carry forward"
        description="Review centre number and candidate number for carry-forward options. Entries lock and fee statements can be generated only after these records are verified."
      />
      <Card className="space-y-3">
        {loading ? <p className="text-sm text-slate-600">Loading…</p> : null}
        {error ? <p className="text-sm text-rose-700">{error}</p> : null}
        {!loading && pending.length === 0 ? (
          <p className="text-sm text-slate-600">No carry-forward records awaiting review.</p>
        ) : null}
        {pending.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="min-w-full text-left text-sm">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="px-2 py-2 font-medium">Student</th>
                  <th className="px-2 py-2 font-medium">Entry</th>
                  <th className="px-2 py-2 font-medium">Source</th>
                  <th className="px-2 py-2 font-medium">Centre / candidate</th>
                  <th className="px-2 py-2 font-medium">Window</th>
                  <th className="px-2 py-2 font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((row) => (
                  <tr key={row.id} className="border-b border-slate-100">
                    <td className="px-2 py-2">
                      {row.cieEntryAssignment.candidate.englishName}
                      {row.cieEntryAssignment.candidate.studentNumber
                        ? ` (${row.cieEntryAssignment.candidate.studentNumber})`
                        : ""}
                    </td>
                    <td className="px-2 py-2">
                      {row.cieEntryAssignment.syllabusCode}/{row.cieEntryAssignment.optionCode}
                    </td>
                    <td className="px-2 py-2">
                      {row.sourceType === "INTERNAL" ? "This school" : "Another centre"}
                    </td>
                    <td className="px-2 py-2">
                      {row.previousCentreNumber} / {row.previousCandidateNumber}
                    </td>
                    <td className="px-2 py-2">{row.cieEntryAssignment.registrationWindow.title}</td>
                    <td className="px-2 py-2">
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={actingId === row.id}
                          onClick={() => void act(row.id, true)}
                          className="rounded bg-emerald-600 px-2 py-1 text-xs font-medium text-white disabled:opacity-50"
                        >
                          Verify
                        </button>
                        <button
                          type="button"
                          disabled={actingId === row.id}
                          onClick={() => void act(row.id, false)}
                          className="rounded border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 disabled:opacity-50"
                        >
                          Reject
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
