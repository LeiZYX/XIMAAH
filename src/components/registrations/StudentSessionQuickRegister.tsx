"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Card } from "@/components/ui/Card";
import { isStudentQuickRegisterWindowOpen } from "@/lib/registrations/student-groups";
import type { CalendarEvent } from "@/lib/types";

type OpenWindow = {
  id: string;
  title: string;
  status?: string;
  studentState?: string;
  studentSelfRegistrationEnabled?: boolean;
  studentRegistrationOpenAt?: string;
  studentRegistrationCloseAt?: string;
  examBoard: { id: string; code: string; name: string };
  examSeries: { id?: string; name: string; year: number };
  includedExamSessions?: Array<{ examSeriesId?: string; name?: string; year?: number }>;
};

type SessionRow = {
  examSessionId: string;
  windowId: string;
  windowTitle: string;
  seriesLabel: string;
  subjectCode: string;
  subjectName: string;
  paperCode: string;
  paperTitle: string;
  dateLabel: string;
  startTime: string | null;
  registrationId: string | null;
  isActive: boolean;
  isLocked: boolean;
};

function matchesQuery(haystack: string, query: string): boolean {
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  const value = haystack.toLowerCase();
  return tokens.every((token) => value.includes(token));
}

function SearchSelect({
  label,
  placeholder,
  value,
  options,
  onChange,
}: {
  label: string;
  placeholder: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find((option) => option.value === value) ?? null;

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const visible = options.filter((option) => matchesQuery(option.label, query));

  return (
    <div ref={rootRef} className="block text-sm">
      <span className="mb-1 block text-slate-600">{label}</span>
      <div className="relative">
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls={`${label}-listbox`}
          placeholder={placeholder}
          value={open ? query : selected?.label ?? ""}
          onFocus={() => {
            setOpen(true);
            setQuery("");
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
          }}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
        {open ? (
          <ul
            id={`${label}-listbox`}
            role="listbox"
            className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
          >
            <li>
              <button
                type="button"
                className="w-full px-3 py-2 text-left text-sm text-slate-500 hover:bg-indigo-50"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => {
                  onChange("");
                  setQuery("");
                  setOpen(false);
                }}
              >
                All
              </button>
            </li>
            {visible.length === 0 ? (
              <li className="px-3 py-2 text-sm text-slate-500">No matches</li>
            ) : (
              visible.map((option) => (
                <li key={option.value} role="option" aria-selected={option.value === value}>
                  <button
                    type="button"
                    className={`w-full px-3 py-2 text-left text-sm hover:bg-indigo-50 ${
                      option.value === value
                        ? "bg-indigo-50 font-medium text-indigo-800"
                        : "text-slate-800"
                    }`}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => {
                      onChange(option.value);
                      setQuery(option.label);
                      setOpen(false);
                    }}
                  >
                    {option.label}
                  </button>
                </li>
              ))
            )}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

function sessionFromEvent(event: CalendarEvent): SessionRow | null {
  if (event.type !== "session") return null;
  const props = event.extendedProps;
  const examSessionId = String(props.entityId ?? "");
  if (!examSessionId) return null;
  if (!props.registrationOpen) return null;
  const start = String(event.start ?? "");
  return {
    examSessionId,
    windowId: String(props.registrationWindowId ?? ""),
    windowTitle: String(props.registrationWindowTitle ?? ""),
    seriesLabel: String(props.examSeries ?? ""),
    subjectCode: String(props.subjectCode ?? ""),
    subjectName: String(props.subject ?? ""),
    paperCode: String(props.paperCode ?? ""),
    paperTitle: String(props.paperTitle ?? ""),
    dateLabel: start.slice(0, 10),
    startTime: props.startTime ? String(props.startTime) : null,
    registrationId: props.registrationId ? String(props.registrationId) : null,
    isActive: Boolean(props.isActive),
    isLocked: Boolean(props.isLocked),
  };
}

export function StudentSessionQuickRegister({
  examBoardId,
  active,
  onChanged,
  onRegistered,
}: {
  examBoardId: string;
  active: boolean;
  onChanged?: () => void;
  onRegistered?: () => void;
}) {
  const [windows, setWindows] = useState<OpenWindow[]>([]);
  const [sessions, setSessions] = useState<SessionRow[]>([]);
  const [windowId, setWindowId] = useState("");
  const [seriesLabel, setSeriesLabel] = useState("");
  const [subjectKey, setSubjectKey] = useState("");
  const [subjectQuery, setSubjectQuery] = useState("");
  const [paperQuery, setPaperQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!examBoardId) return;
    setLoading(true);
    setError(null);
    try {
      const [windowsRes, calendarRes] = await Promise.all([
        fetch("/api/registration-windows?scope=student&allYears=true"),
        fetch(`/api/calendar?examBoardId=${encodeURIComponent(examBoardId)}&showKeyDates=false`),
      ]);
      const windowsJson = windowsRes.ok ? await windowsRes.json() : [];
      const calendarJson = calendarRes.ok ? await calendarRes.json() : [];
      const nextWindows = (Array.isArray(windowsJson) ? windowsJson : []).filter(
        (window: OpenWindow) =>
          window.examBoard?.id === examBoardId && isStudentQuickRegisterWindowOpen(window),
      ) as OpenWindow[];
      const openWindowIds = new Set(nextWindows.map((window) => window.id));
      const nextSessions = (Array.isArray(calendarJson) ? calendarJson : [])
        .map((event: CalendarEvent) => sessionFromEvent(event))
        .filter(
          (row: SessionRow | null): row is SessionRow =>
            Boolean(row) && openWindowIds.has(row!.windowId),
        );
      setWindows(nextWindows);
      setSessions(nextSessions);
      setWindowId((current) =>
        nextWindows.some((window) => window.id === current) ? current : (nextWindows[0]?.id ?? ""),
      );
    } catch {
      setWindows([]);
      setSessions([]);
      setError("Could not load exams for quick registration.");
    } finally {
      setLoading(false);
    }
  }, [examBoardId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (active) void load();
  }, [active, load]);

  const windowSessions = useMemo(
    () => sessions.filter((row) => !windowId || row.windowId === windowId),
    [sessions, windowId],
  );

  const seriesOptions = useMemo(() => {
    const labels = [...new Set(windowSessions.map((row) => row.seriesLabel).filter(Boolean))];
    return labels.map((label) => ({ value: label, label }));
  }, [windowSessions]);

  const subjectOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const row of windowSessions) {
      if (seriesLabel && row.seriesLabel !== seriesLabel) continue;
      const key = `${row.subjectCode}::${row.subjectName}`;
      const label = row.subjectCode ? `${row.subjectCode} — ${row.subjectName}` : row.subjectName;
      if (!map.has(key)) map.set(key, label);
    }
    return [...map.entries()]
      .map(([value, label]) => ({ value, label }))
      .sort((left, right) => left.label.localeCompare(right.label));
  }, [seriesLabel, windowSessions]);

  const chosenSearch = Boolean(subjectKey || subjectQuery.trim() || paperQuery.trim());

  const visibleSessions = useMemo(() => {
    if (!chosenSearch) return [];
    return windowSessions.filter((row) => {
      if (seriesLabel && row.seriesLabel !== seriesLabel) return false;
      if (subjectKey) {
        const key = `${row.subjectCode}::${row.subjectName}`;
        if (key !== subjectKey) return false;
      } else if (subjectQuery.trim()) {
        if (!matchesQuery(`${row.subjectCode} ${row.subjectName}`, subjectQuery)) return false;
      }
      if (paperQuery.trim()) {
        if (!matchesQuery(`${row.paperCode} ${row.paperTitle}`, paperQuery)) return false;
      }
      return true;
    });
  }, [chosenSearch, paperQuery, seriesLabel, subjectKey, subjectQuery, windowSessions]);

  async function register(examSessionId: string) {
    setActionId(examSessionId);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch("/api/registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ examSessionId }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not register this exam");
      setMessage("Exam added to your registration list.");
      await load();
      onChanged?.();
      onRegistered?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not register this exam");
    } finally {
      setActionId(null);
    }
  }

  async function remove(registrationId: string, examSessionId: string) {
    setActionId(examSessionId);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(`/api/registrations/${registrationId}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error ?? "Could not remove exam");
      setMessage("Exam removed from your registration list.");
      await load();
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not remove exam");
    } finally {
      setActionId(null);
    }
  }

  if (loading) {
    return (
      <Card>
        <p className="text-sm text-slate-600">Loading registration options...</p>
      </Card>
    );
  }

  if (windows.length === 0) {
    return (
      <Card>
        <p className="text-sm text-slate-600">No registration window is currently available.</p>
      </Card>
    );
  }

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-slate-900">Quick register</h2>
        <p className="text-sm text-slate-600">
          Choose a registration window, then search by subject code or name. Each row is one exam
          session.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-slate-600">Registration window</span>
          <select
            value={windowId}
            onChange={(event) => {
              setWindowId(event.target.value);
              setSeriesLabel("");
              setSubjectKey("");
            }}
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            {windows.map((window) => (
              <option key={window.id} value={window.id}>
                {window.title}
              </option>
            ))}
          </select>
        </label>
        <SearchSelect
          label="Series"
          placeholder="Search series"
          value={seriesLabel}
          options={seriesOptions}
          onChange={setSeriesLabel}
        />
        <SearchSelect
          label="Subject"
          placeholder="Search subject code or name"
          value={subjectKey}
          options={subjectOptions}
          onChange={(value) => {
            setSubjectKey(value);
            setSubjectQuery("");
          }}
        />
        <label className="block text-sm">
          <span className="mb-1 block text-slate-600">Paper (optional)</span>
          <input
            value={paperQuery}
            onChange={(event) => setPaperQuery(event.target.value)}
            placeholder="Search paper code or title"
            className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
        </label>
      </div>

      <label className="block text-sm">
        <span className="mb-1 block text-slate-600">Subject search</span>
        <input
          value={subjectQuery}
          onChange={(event) => {
            setSubjectQuery(event.target.value);
            if (event.target.value.trim()) setSubjectKey("");
          }}
          placeholder="Type a subject code or name to list matching sessions"
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
        />
      </label>

      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
      {message ? <p className="text-sm text-emerald-800">{message}</p> : null}

      {!chosenSearch ? (
        <p className="text-sm text-slate-600">
          Search for a subject, or type a paper, to see exam sessions.
        </p>
      ) : visibleSessions.length === 0 ? (
        <p className="text-sm text-slate-600">No matching exam sessions in this window.</p>
      ) : (
        <ul className="space-y-2">
          {visibleSessions.map((row) => (
            <li
              key={row.examSessionId}
              className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5"
            >
              <div>
                <p className="font-medium text-slate-900">
                  {row.subjectCode ? `${row.subjectCode} · ` : ""}
                  {row.subjectName}
                </p>
                <p className="text-sm text-slate-600">
                  {row.paperCode}
                  {row.paperTitle ? ` · ${row.paperTitle}` : ""}
                </p>
                <p className="text-sm text-slate-600">
                  {row.dateLabel}
                  {row.startTime ? ` · ${row.startTime}` : ""}
                  {row.seriesLabel ? ` · ${row.seriesLabel}` : ""}
                </p>
              </div>
              {row.isLocked ? (
                <span className="text-sm font-medium text-indigo-700">Locked after deadline</span>
              ) : row.isActive && row.registrationId ? (
                <button
                  type="button"
                  disabled={actionId === row.examSessionId}
                  onClick={() => void remove(row.registrationId!, row.examSessionId)}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                >
                  Remove
                </button>
              ) : (
                <button
                  type="button"
                  disabled={actionId === row.examSessionId}
                  onClick={() => void register(row.examSessionId)}
                  className="rounded-lg bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  Register
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
