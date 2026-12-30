"use client";

import { useCallback, useEffect, useState } from "react";
import { ExamBoardTabs } from "@/components/student/ExamBoardTabs";
import { useStudentBoardTab } from "@/components/student/useStudentBoardTab";
import { StudentCieRegistrationPanel } from "@/components/registrations/StudentCieRegistrationPanel";
import { StudentRegistrationGroups } from "@/components/registrations/StudentRegistrationGroups";
import { StudentSessionQuickRegister } from "@/components/registrations/StudentSessionQuickRegister";
import { resolveExamBoardBranch } from "@/lib/exam-boards/branch";
import type { StudentRegistrationRow } from "@/lib/registrations/student-groups";

export function StudentRegistrationsClient() {
  const { tabs, selected, loading: boardsLoading, selectBoard, reloadBoards } =
    useStudentBoardTab();
  const [registrations, setRegistrations] = useState<StudentRegistrationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch("/api/registrations/me");
      if (!response.ok) throw new Error("Failed to load registrations");
      const data = await response.json();
      setRegistrations(Array.isArray(data) ? data : []);
    } catch {
      setError("Could not load registrations.");
      setRegistrations([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleRemove(id: string) {
    setActionId(id);
    setError(null);
    try {
      const response = await fetch(`/api/registrations/${id}`, { method: "DELETE" });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.error ?? "Could not remove exam");
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove exam");
    } finally {
      setActionId(null);
    }
  }

  function handleBoardChange(slug: string) {
    selectBoard(slug);
    void reloadBoards();
    void load();
  }

  return (
    <div className="space-y-6">
      {boardsLoading ? (
        <p className="text-sm text-slate-600">Loading exam boards...</p>
      ) : (
        <ExamBoardTabs
          tabs={tabs}
          selectedSlug={selected?.slug ?? ""}
          onSelect={handleBoardChange}
          ariaLabel="Exam boards for registrations"
        />
      )}

      {error ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      ) : null}

      {tabs.map((tab) => {
        const active = selected?.slug === tab.slug;
        const branch = resolveExamBoardBranch(tab.code, tab.name);
        const hideEditRegistration = branch !== "CIE";
        return (
          <div
            key={tab.slug}
            role="tabpanel"
            hidden={!active}
            className={active ? "space-y-6" : "hidden"}
          >
            {branch === "CIE" ? (
              <StudentCieRegistrationPanel active={active} onChanged={() => void load()} />
            ) : (
              <StudentSessionQuickRegister
                examBoardId={tab.id}
                active={active}
                onChanged={() => void load()}
              />
            )}

            {loading ? (
              <p className="text-sm text-slate-600">Loading...</p>
            ) : (
              <StudentRegistrationGroups
                registrations={registrations}
                actionId={actionId}
                onRemove={handleRemove}
                onRefresh={load}
                examBoardId={tab.id}
                examBoardCode={tab.code}
                hideEditRegistration={hideEditRegistration}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}
