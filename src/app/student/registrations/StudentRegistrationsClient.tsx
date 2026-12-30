"use client";

import { useCallback, useEffect, useState } from "react";
import { ExamBoardTabs } from "@/components/student/ExamBoardTabs";
import { useStudentBoardTab } from "@/components/student/useStudentBoardTab";
import { StudentCieRegistrationPanel } from "@/components/registrations/StudentCieRegistrationPanel";
import { StudentRegistrationGroups } from "@/components/registrations/StudentRegistrationGroups";
import { StudentSessionQuickRegister } from "@/components/registrations/StudentSessionQuickRegister";
import { resolveExamBoardBranch } from "@/lib/exam-boards/branch";
import type { StudentRegistrationRow } from "@/lib/registrations/student-groups";

type ShortcutSection = "quick" | "mine";

function quickRegisterSectionId(slug: string) {
  return `quick-register-${slug}`;
}

function myRegistrationSectionId(slug: string) {
  return `my-registration-${slug}`;
}

function myRegistrationLatestId(slug: string) {
  return `my-registration-latest-${slug}`;
}

function scrollToSection(id: string) {
  const node = document.getElementById(id);
  if (!node) return;
  node.scrollIntoView({ behavior: "smooth", block: "start" });
  if (node instanceof HTMLElement) {
    node.focus({ preventScroll: true });
  }
}

function scrollToMyRegistration(slug: string) {
  const latest = document.getElementById(myRegistrationLatestId(slug));
  if (latest) {
    latest.scrollIntoView({ behavior: "smooth", block: "start" });
    if (latest instanceof HTMLElement) latest.focus({ preventScroll: true });
    return;
  }
  scrollToSection(myRegistrationSectionId(slug));
}

function shortcutButtonClass(active: boolean) {
  return active
    ? "flex-1 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-2 text-left text-sm font-medium text-indigo-800 lg:flex-none"
    : "flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-left text-sm font-medium text-slate-800 hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-800 lg:flex-none";
}

export function StudentRegistrationsClient() {
  const { tabs, selected, loading: boardsLoading, selectBoard, reloadBoards } =
    useStudentBoardTab();
  const [registrations, setRegistrations] = useState<StudentRegistrationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [searchResetKey, setSearchResetKey] = useState(0);
  const [pendingRegistrationScroll, setPendingRegistrationScroll] = useState<string | null>(null);
  const [activeShortcut, setActiveShortcut] = useState<ShortcutSection>("quick");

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

  useEffect(() => {
    if (!pendingRegistrationScroll || loading) return;
    const slug = pendingRegistrationScroll;
    const frame = window.requestAnimationFrame(() => {
      scrollToMyRegistration(slug);
      setActiveShortcut("mine");
      setPendingRegistrationScroll(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [loading, pendingRegistrationScroll, registrations]);

  useEffect(() => {
    const slug = selected?.slug;
    if (!slug) return;

    const quick = document.getElementById(quickRegisterSectionId(slug));
    const mine = document.getElementById(myRegistrationSectionId(slug));
    if (!quick || !mine) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        const top = visible[0]?.target;
        if (top === mine) setActiveShortcut("mine");
        else if (top === quick) setActiveShortcut("quick");
      },
      { rootMargin: "-20% 0px -55% 0px", threshold: [0, 0.25, 0.5, 1] },
    );
    observer.observe(quick);
    observer.observe(mine);
    return () => observer.disconnect();
  }, [loading, registrations, selected?.slug]);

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
    if (selected?.slug && selected.slug !== slug) {
      setSearchResetKey((value) => value + 1);
    }
    selectBoard(slug);
    setActiveShortcut("quick");
    void reloadBoards();
    void load();
  }

  async function handleRegistered(slug: string) {
    setPendingRegistrationScroll(slug);
    await load();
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
        return (
          <div
            key={tab.slug}
            role="tabpanel"
            hidden={!active}
            className={active ? "space-y-6" : "hidden"}
          >
            <div className="flex flex-col gap-4 lg:flex-row lg:items-start">
              <nav
                aria-label={`${tab.displayName} registration shortcuts`}
                className="sticky top-0 z-20 -mx-4 flex gap-2 bg-[var(--background)] px-4 py-2 sm:-mx-6 sm:px-6 lg:top-6 lg:z-10 lg:mx-0 lg:w-40 lg:shrink-0 lg:flex-col lg:bg-transparent lg:px-0 lg:py-0"
              >
                <button
                  type="button"
                  onClick={() => {
                    setActiveShortcut("quick");
                    scrollToSection(quickRegisterSectionId(tab.slug));
                  }}
                  className={shortcutButtonClass(active && activeShortcut === "quick")}
                  aria-current={active && activeShortcut === "quick" ? "true" : undefined}
                >
                  Quick Register
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveShortcut("mine");
                    scrollToMyRegistration(tab.slug);
                  }}
                  className={shortcutButtonClass(active && activeShortcut === "mine")}
                  aria-current={active && activeShortcut === "mine" ? "true" : undefined}
                >
                  My Registration
                </button>
              </nav>

              <div className="min-w-0 flex-1 space-y-6">
                <div
                  id={quickRegisterSectionId(tab.slug)}
                  tabIndex={-1}
                  className="scroll-mt-24"
                >
                  {branch === "CIE" ? (
                    <StudentCieRegistrationPanel
                      key={`cie-${tab.slug}-${searchResetKey}`}
                      active={active}
                      onChanged={() => void load()}
                      onRegistered={() => void handleRegistered(tab.slug)}
                    />
                  ) : (
                    <StudentSessionQuickRegister
                      key={`session-${tab.slug}-${searchResetKey}`}
                      examBoardId={tab.id}
                      active={active}
                      onChanged={() => void load()}
                      onRegistered={() => void handleRegistered(tab.slug)}
                    />
                  )}
                </div>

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
                    sectionId={myRegistrationSectionId(tab.slug)}
                    latestCardId={myRegistrationLatestId(tab.slug)}
                  />
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}
