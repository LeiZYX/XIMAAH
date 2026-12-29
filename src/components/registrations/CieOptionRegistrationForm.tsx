"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { classifyOptionComponent } from "@/lib/cie/component-kind";
import { normalizeComponentCode } from "@/lib/cie/option-match";

function matchesSyllabusQuery(label: string, query: string): boolean {
  const haystack = label.toLowerCase();
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.every((token) => haystack.includes(token));
}

function SyllabusSearchSelect({
  value,
  options,
  onChange,
}: {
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

  const visible = options.filter((option) => matchesSyllabusQuery(option.label, query));

  return (
    <div ref={rootRef} className="block text-sm">
      <span className="mb-1 block text-slate-600">Syllabus</span>
      <div className="relative">
        <input
          type="text"
          role="combobox"
          aria-expanded={open}
          aria-controls="cie-syllabus-listbox"
          placeholder="Search syllabus code or title"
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
            id="cie-syllabus-listbox"
            role="listbox"
            className="absolute z-20 mt-1 max-h-56 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
          >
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

export type CieOptionRow = {
  id: string;
  syllabusCode: string;
  syllabusTitle: string | null;
  optionCode: string;
  componentCodes: string[];
  carryForwardComponentCodes?: string[];
  otherComponentCodes?: string[];
  officialDescription?: string | null;
  carryForwardMinRecords?: number;
  carryForwardMaxRecords?: number;
  subjectId: string | null;
};

type SyllabusSession = {
  id: string;
  paperCode: string;
  paperTitle: string;
  date: string;
};

type ComponentDisplay = {
  key: string;
  code: string;
  title: string;
  date: string | null;
  inCombination: boolean;
};

export type CieOptionRegistrationFormProps = {
  registrationWindowId: string;
  /** Pre-select syllabus (e.g. from calendar subject code). */
  initialSyllabusCode?: string;
  /** When set, register for this candidate (staff). Otherwise current student. */
  candidateId?: string;
  apiPath?: string;
  submitLabel?: string;
  showWithdraw?: boolean;
  onSuccess?: (result: { pendingConfirmation?: boolean; syllabusCode: string; optionCode: string }) => void;
  onError?: (message: string) => void;
  compact?: boolean;
};

export function CieOptionRegistrationForm({
  registrationWindowId,
  initialSyllabusCode,
  candidateId,
  apiPath = "/api/cie/registrations",
  onSuccess,
  onError,
  compact = false,
}: CieOptionRegistrationFormProps) {
  const [options, setOptions] = useState<CieOptionRow[]>([]);
  const [syllabusCodeState, setSyllabusCode] = useState(initialSyllabusCode ?? "");
  const [optionCodeState, setOptionCode] = useState("");
  const [sessions, setSessions] = useState<SyllabusSession[]>([]);
  const [carrySource, setCarrySource] = useState<"INTERNAL" | "EXTERNAL">("INTERNAL");
  const [externalCentre, setExternalCentre] = useState("");
  const [externalCandidate, setExternalCandidate] = useState("");
  const [schoolReady, setSchoolReady] = useState(true);
  const [schoolError, setSchoolError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reportError = useCallback(
    (msg: string) => {
      setError(msg);
      onError?.(msg);
    },
    [onError],
  );

  const loadOptions = useCallback(async () => {
    if (!registrationWindowId) return;
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(
        `${apiPath}?registrationWindowId=${encodeURIComponent(registrationWindowId)}`,
      );
      const data = (await res.json()) as { options?: CieOptionRow[]; error?: string };
      if (!res.ok) throw new Error(data.error ?? "Failed to load CIE options");
      setOptions(data.options ?? []);
    } catch (err) {
      setOptions([]);
      reportError(err instanceof Error ? err.message : "Failed to load options");
    } finally {
      setLoading(false);
    }
  }, [apiPath, registrationWindowId, reportError]);

  useEffect(() => {
    void loadOptions();
  }, [loadOptions]);

  const syllabuses = useMemo(() => {
    const map = new Map<string, string | null>();
    for (const row of options) {
      if (!map.has(row.syllabusCode)) map.set(row.syllabusCode, row.syllabusTitle);
    }
    return [...map.entries()].map(([code, title]) => ({
      value: code,
      label: title ? `${code} — ${title}` : code,
    }));
  }, [options]);

  const syllabusCode =
    syllabusCodeState || initialSyllabusCode || syllabuses[0]?.value || "";

  const optionsForSyllabus = useMemo(
    () => options.filter((row) => row.syllabusCode === syllabusCode),
    [options, syllabusCode],
  );

  const optionCode = optionsForSyllabus.some((row) => row.optionCode === optionCodeState)
    ? optionCodeState
    : (optionsForSyllabus[0]?.optionCode ?? "");

  const selectedOption = optionsForSyllabus.find((row) => row.optionCode === optionCode);
  const carryForwardCodes = selectedOption?.carryForwardComponentCodes ?? [];
  const needsCarryForward = carryForwardCodes.length > 0;

  const loadSessions = useCallback(async () => {
    if (!registrationWindowId || !syllabusCode) {
      setSessions([]);
      return;
    }
    const subjectId = optionsForSyllabus[0]?.subjectId;
    const params = new URLSearchParams({
      registrationWindowId,
      syllabusCode,
    });
    if (subjectId) params.set("subjectId", subjectId);
    const res = await fetch(`/api/cie/sessions?${params.toString()}`);
    const data = (await res.json()) as { sessions?: SyllabusSession[]; error?: string };
    if (!res.ok) {
      setSessions([]);
      reportError(data.error ?? "Failed to load sessions");
      return;
    }
    setSessions(data.sessions ?? []);
  }, [optionsForSyllabus, registrationWindowId, reportError, syllabusCode]);

  useEffect(() => {
    void loadSessions();
  }, [loadSessions]);

  useEffect(() => {
    if (!needsCarryForward || !registrationWindowId) return;
    const params = new URLSearchParams({ registrationWindowId });
    if (candidateId) params.set("candidateId", candidateId);
    fetch(`/api/cie/carry-forward?${params.toString()}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          schoolReady?: boolean;
          schoolError?: string;
        };
        setSchoolReady(Boolean(data.schoolReady));
        setSchoolError(data.schoolError ?? null);
      })
      .catch(() => {
        setSchoolReady(false);
        setSchoolError("Could not load school centre and candidate number.");
      });
  }, [candidateId, needsCarryForward, registrationWindowId]);

  const components = useMemo<ComponentDisplay[]>(() => {
    const selected = new Set(
      (selectedOption?.componentCodes ?? []).map((code) => normalizeComponentCode(code)),
    );
    const seen = new Set<string>();
    const rows: ComponentDisplay[] = [];

    for (const session of sessions) {
      const code = normalizeComponentCode(session.paperCode) || session.paperCode;
      if (!code || seen.has(code)) continue;
      seen.add(code);
      rows.push({
        key: session.id,
        code,
        title: session.paperTitle,
        date: session.date,
        inCombination: selected.has(code),
      });
    }

    const catalogueCodes = [
      ...new Set(
        optionsForSyllabus.flatMap((row) =>
          row.componentCodes.map((code) => normalizeComponentCode(code)).filter(Boolean),
        ),
      ),
    ].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    for (const code of catalogueCodes) {
      if (seen.has(code)) continue;
      seen.add(code);
      rows.push({
        key: `code-${code}`,
        code,
        title: "",
        date: null,
        inCombination: selected.has(code),
      });
    }

    return rows.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  }, [optionsForSyllabus, selectedOption?.componentCodes, sessions]);

  async function submit() {
    if (!registrationWindowId || !syllabusCode || !optionCode) return;
    setSubmitting(true);
    setMessage(null);
    setError(null);
    try {
      const carryForwardRecords = needsCarryForward
        ? [
            carrySource === "INTERNAL"
              ? { sourceType: "INTERNAL" as const }
              : {
                  sourceType: "EXTERNAL" as const,
                  previousCentreNumber: externalCentre,
                  previousCandidateNumber: externalCandidate,
                },
          ]
        : [];
      const res = await fetch(apiPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register-option",
          registrationWindowId,
          syllabusCode,
          optionCode,
          subjectId: selectedOption?.subjectId ?? undefined,
          carryForwardRecords,
          ...(candidateId ? { candidateId } : {}),
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        pendingConfirmation?: boolean;
        assignment?: { optionCode: string; syllabusCode: string };
      };
      if (!res.ok) throw new Error(data.error ?? "Registration failed");

      const finalOption = data.assignment?.optionCode ?? optionCode;
      const msg = data.pendingConfirmation
        ? `Registered ${syllabusCode}/${finalOption} — awaiting subject-teacher confirmation.`
        : `Registered ${syllabusCode}/${finalOption}.`;
      setMessage(msg);
      onSuccess?.({
        pendingConfirmation: data.pendingConfirmation,
        syllabusCode,
        optionCode: finalOption,
      });
    } catch (err) {
      reportError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return <p className="text-sm text-slate-600">Loading CIE options…</p>;
  }

  if (options.length === 0) {
    return (
      <p className="text-sm text-amber-800">
        No CIE options are configured for this series yet. Ask the Exams Office to import the option
        catalogue.
      </p>
    );
  }

  return (
    <div className={compact ? "space-y-3" : "space-y-4"}>
      <SyllabusSearchSelect
        value={syllabusCode}
        options={syllabuses}
        onChange={(value) => {
          setSyllabusCode(value);
          setOptionCode("");
        }}
      />

      {optionsForSyllabus.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">Combination</p>
          <div
            role="tablist"
            aria-label="Combination"
            className="flex flex-wrap gap-1 rounded-lg border border-slate-200 p-1"
          >
            {optionsForSyllabus.map((option) => {
              const selected = option.optionCode === optionCode;
              const papers = option.componentCodes.join(", ");
              return (
                <button
                  key={option.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  aria-label={`${option.optionCode} (${papers})`}
                  title={papers}
                  onClick={() => setOptionCode(option.optionCode)}
                  className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                    selected
                      ? "bg-indigo-600 text-white"
                      : "text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {option.optionCode}
                </button>
              );
            })}
          </div>
        </div>
      ) : null}

      {selectedOption ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">
            Components in {selectedOption.optionCode} are ticked. Other syllabus components are shown
            in grey.
          </p>
          {components.length === 0 ? (
            <p className="text-sm text-amber-800">No components for this syllabus in the window.</p>
          ) : (
            <ul className="max-h-48 space-y-1 overflow-y-auto rounded-lg border border-slate-200 p-2">
              {components.map((component) => (
                <li key={component.key}>
                  <label
                    className={`flex items-start gap-2 text-sm ${
                      component.inCombination ? "text-slate-800" : "text-slate-400"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={component.inCombination}
                      disabled
                      readOnly
                      className="mt-1"
                    />
                    <span>
                      {component.code}
                      {component.title ? ` — ${component.title}` : ""}
                      {component.inCombination && selectedOption
                        ? classifyOptionComponent(component.code, selectedOption) ===
                          "CARRY_FORWARD"
                          ? " · Carry forward"
                          : classifyOptionComponent(component.code, selectedOption) === "OTHER"
                            ? " · Other assessment"
                            : " · Examination"
                        : ""}
                      {component.date ? (
                        <span className="block text-xs text-slate-500">
                          {new Date(component.date).toLocaleString()}
                        </span>
                      ) : null}
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}

      {needsCarryForward ? (
        <div className="space-y-2 rounded-lg border border-slate-200 p-3">
          <p className="text-sm font-medium text-slate-800">Carry forward</p>
          <p className="text-xs text-slate-600">
            Carry-forward components: {carryForwardCodes.join(", ")}. Choose this school or enter
            another centre.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="cie-cf-source"
              checked={carrySource === "INTERNAL"}
              onChange={() => setCarrySource("INTERNAL")}
            />
            This school
          </label>
          {carrySource === "INTERNAL" && !schoolReady ? (
            <p className="text-sm text-amber-800">{schoolError}</p>
          ) : null}
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="cie-cf-source"
              checked={carrySource === "EXTERNAL"}
              onChange={() => setCarrySource("EXTERNAL")}
            />
            Another centre
          </label>
          {carrySource === "EXTERNAL" ? (
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1 block text-slate-600">Centre number</span>
                <input
                  value={externalCentre}
                  onChange={(e) => setExternalCentre(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
              <label className="block text-sm">
                <span className="mb-1 block text-slate-600">Candidate number</span>
                <input
                  value={externalCandidate}
                  onChange={(e) => setExternalCandidate(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                />
              </label>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={submitting || !optionCode || (needsCarryForward && carrySource === "INTERNAL" && !schoolReady)}
          onClick={() => void submit()}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {submitting ? "Saving…" : "Register"}
        </button>
      </div>

      {message ? <p className="text-sm text-emerald-800">{message}</p> : null}
      {error ? <p className="text-sm text-rose-700">{error}</p> : null}
    </div>
  );
}
