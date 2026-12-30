"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  cieComponentKindLabel,
  classifySyllabusComponent,
} from "@/lib/cie/component-kind";
import { optionVisibleToStudents } from "@/lib/cie/entry-classification";
import { normalizeComponentCode } from "@/lib/cie/option-match";
import {
  formatCieStudentSessionWhen,
  studentCieEntryRouteLabel,
  studentCieGuideLines,
  studentCieQualificationTypeLabel,
} from "@/lib/cie/student-display";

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
  asLevelOnly?: boolean;
  derivedRoute?: string;
  reviewStatus?: string;
  officialComponentSnapshot?: unknown;
  allowedPreviousSeries?: string[];
  qualificationLevel?: string | null;
  qualificationName?: string | null;
  components?: Array<{
    code: string;
    title: string | null;
    kind: "EXAMINATION" | "CARRY_FORWARD" | "OTHER" | "UNKNOWN";
  }>;
  guide?: { lines: string[]; previousResultsNeeded?: boolean; routeLabel?: string };
};

type SyllabusSession = {
  id: string;
  paperCode: string;
  paperTitle: string;
  date: string;
  startTime?: string | null;
};

type SyllabusPaper = {
  paperCode: string;
  paperTitle: string;
};

type ComponentDisplay = {
  key: string;
  code: string;
  title: string;
  date: string | null;
  startTime: string | null;
  inCombination: boolean;
  kindLabel: string;
  kind: "EXAMINATION" | "CARRY_FORWARD" | "OTHER" | "UNKNOWN";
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
  /** Student My Exam Registrations page only. Calendar and staff keep the default display. */
  variant?: "default" | "student";
};

function StudentCieOptionGuide({ option }: { option: CieOptionRow }) {
  const qualificationType = studentCieQualificationTypeLabel(
    option.qualificationLevel,
    option.qualificationName,
  );
  const entryRoute = studentCieEntryRouteLabel({
    qualificationLevel: option.qualificationLevel,
    asLevelOnly: option.asLevelOnly,
    derivedRoute: option.derivedRoute,
    reviewStatus: option.reviewStatus,
  });
  const lines = studentCieGuideLines({
    qualificationLevel: option.qualificationLevel,
    asLevelOnly: option.asLevelOnly,
    derivedRoute: option.derivedRoute,
    reviewStatus: option.reviewStatus,
    carryForwardComponentCodes: option.carryForwardComponentCodes,
    components: option.components,
    allowedPreviousSeries: option.allowedPreviousSeries,
  });

  return (
    <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
      <p className="font-medium text-slate-800">Option guide</p>
      <dl className="mt-2 grid gap-1 sm:grid-cols-2">
        {qualificationType ? (
          <div>
            <dt className="text-slate-500">Qualification type</dt>
            <dd className="font-medium text-slate-800">{qualificationType}</dd>
          </div>
        ) : null}
        {entryRoute ? (
          <div>
            <dt className="text-slate-500">Entry route</dt>
            <dd className="font-medium text-slate-800">{entryRoute}</dd>
          </div>
        ) : null}
      </dl>
      <ul className="mt-2 list-disc space-y-1 pl-5">
        {lines.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
    </div>
  );
}

function StudentCieComponentLists({
  optionCode,
  components,
  showAll,
  onToggleShowAll,
}: {
  optionCode: string;
  components: ComponentDisplay[];
  showAll: boolean;
  onToggleShowAll: () => void;
}) {
  const current = components.filter((component) => component.inCombination);
  const visible = showAll ? components : current;
  const examination = visible.filter(
    (component) => component.kind === "EXAMINATION" || component.kind === "UNKNOWN",
  );
  const carryForward = visible.filter((component) => component.kind === "CARRY_FORWARD");
  const other = visible.filter((component) => component.kind === "OTHER");

  function renderGroup(title: string, rows: ComponentDisplay[]) {
    if (rows.length === 0) return null;
    return (
      <div>
        <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">{title}</p>
        <ul className="space-y-1 rounded-lg border border-slate-200 p-2">
          {rows.map((component) => {
            const when = formatCieStudentSessionWhen(component.date, component.startTime);
            return (
              <li
                key={component.key}
                className={`text-sm ${component.inCombination ? "text-slate-800" : "text-slate-400"}`}
              >
                {component.code}
                {component.title ? ` — ${component.title}` : ""}
                {when ? <span className="block text-xs text-slate-500">{when}</span> : null}
              </li>
            );
          })}
        </ul>
      </div>
    );
  }

  if (components.length === 0) {
    return (
      <p className="text-sm text-amber-800">No components for this syllabus in the window.</p>
    );
  }

  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-600">Components in entry option {optionCode}</p>
      {current.length === 0 && !showAll ? (
        <p className="text-sm text-amber-800">No components for this entry option.</p>
      ) : (
        <>
          {renderGroup("Examination", examination)}
          {renderGroup("Carry forward", carryForward)}
          {renderGroup("Other assessment", other)}
        </>
      )}
      {components.some((component) => !component.inCombination) ? (
        <button
          type="button"
          onClick={onToggleShowAll}
          className="text-sm font-medium text-indigo-600 hover:text-indigo-700"
        >
          {showAll ? "Show only this entry option" : "View all syllabus components"}
        </button>
      ) : null}
    </div>
  );
}

export function CieOptionRegistrationForm({
  registrationWindowId,
  initialSyllabusCode,
  candidateId,
  apiPath = "/api/cie/registrations",
  onSuccess,
  onError,
  compact = false,
  variant = "default",
}: CieOptionRegistrationFormProps) {
  const studentDisplay = variant === "student";
  const [showAllSyllabusComponents, setShowAllSyllabusComponents] = useState(false);
  const [options, setOptions] = useState<CieOptionRow[]>([]);
  const [syllabusCodeState, setSyllabusCode] = useState(initialSyllabusCode ?? "");
  const [optionCodeState, setOptionCode] = useState("");
  const [sessions, setSessions] = useState<SyllabusSession[]>([]);
  const [papers, setPapers] = useState<SyllabusPaper[]>([]);
  const [hasPreviousResults, setHasPreviousResults] = useState<"yes" | "no" | "">("");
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

  const officialTitles = useMemo(() => {
    const titles = new Map<string, string>();
    for (const option of optionsForSyllabus) {
      for (const component of option.components ?? []) {
        const code = normalizeComponentCode(component.code);
        if (code && component.title && !titles.has(code)) titles.set(code, component.title);
      }
    }
    return titles;
  }, [optionsForSyllabus]);

  const optionCode = optionsForSyllabus.some((row) => row.optionCode === optionCodeState)
    ? optionCodeState
    : (optionsForSyllabus[0]?.optionCode ?? "");

  const selectedOption = optionsForSyllabus.find((row) => row.optionCode === optionCode);
  const carryForwardCodes = selectedOption?.carryForwardComponentCodes ?? [];
  const needsCarryForward = carryForwardCodes.length > 0;

  const loadSessions = useCallback(async () => {
    if (!registrationWindowId || !syllabusCode) {
      setSessions([]);
      setPapers([]);
      return;
    }
    const subjectId = optionsForSyllabus[0]?.subjectId;
    const params = new URLSearchParams({
      registrationWindowId,
      syllabusCode,
    });
    if (subjectId) params.set("subjectId", subjectId);
    const res = await fetch(`/api/cie/sessions?${params.toString()}`);
    const data = (await res.json()) as {
      sessions?: SyllabusSession[];
      papers?: SyllabusPaper[];
      error?: string;
    };
    if (!res.ok) {
      setSessions([]);
      setPapers([]);
      reportError(data.error ?? "Failed to load sessions");
      return;
    }
    setSessions(data.sessions ?? []);
    setPapers(data.papers ?? []);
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
          error?: string;
        };
        if (!res.ok) {
          setSchoolReady(false);
          setSchoolError(
            data.schoolError ??
              data.error ??
              "Could not load school centre and candidate number.",
          );
          return;
        }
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
    const titles = new Map<string, string>();
    for (const paper of papers) {
      const code = normalizeComponentCode(paper.paperCode) || paper.paperCode;
      if (code && paper.paperTitle && !titles.has(code)) titles.set(code, paper.paperTitle);
    }
    const seen = new Set<string>();
    const rows: ComponentDisplay[] = [];

    const pushRow = (row: Omit<ComponentDisplay, "kindLabel" | "inCombination" | "kind">) => {
      const kind = classifySyllabusComponent(row.code, optionsForSyllabus);
      const optionKind = selectedOption?.components?.find(
        (component) => normalizeComponentCode(component.code) === row.code,
      )?.kind;
      rows.push({
        ...row,
        inCombination: selected.has(row.code),
        kind: optionKind ?? kind,
        kindLabel: cieComponentKindLabel(kind),
      });
    };

    for (const session of sessions) {
      const code = normalizeComponentCode(session.paperCode) || session.paperCode;
      if (!code || seen.has(code)) continue;
      seen.add(code);
      pushRow({
        key: session.id,
        code,
        title: officialTitles.get(code) || session.paperTitle || titles.get(code) || "",
        date: session.date,
        startTime: session.startTime ?? null,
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
      pushRow({
        key: `code-${code}`,
        code,
        title: officialTitles.get(code) || titles.get(code) || "",
        date: null,
        startTime: null,
      });
    }

    return rows.sort((a, b) => a.code.localeCompare(b.code, undefined, { numeric: true }));
  }, [officialTitles, optionsForSyllabus, papers, selectedOption?.componentCodes, selectedOption?.components, sessions]);

  async function submit() {
    if (!registrationWindowId || !syllabusCode || !optionCode) return;
    if (needsCarryForward && hasPreviousResults !== "yes") {
      reportError(
        hasPreviousResults === "no"
          ? "This option needs previous results. Choose an option that does not carry forward."
          : "Say whether you have previous results before registering this option.",
      );
      return;
    }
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
          setHasPreviousResults("");
          setShowAllSyllabusComponents(false);
        }}
      />

      {optionsForSyllabus.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">{studentDisplay ? "Entry Option" : "Combination"}</p>
          <div
            role="tablist"
            aria-label={studentDisplay ? "Entry Option" : "Combination"}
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
                  onClick={() => {
                    setOptionCode(option.optionCode);
                    setHasPreviousResults("");
                    setShowAllSyllabusComponents(false);
                  }}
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
          {studentDisplay ? (
            <StudentCieOptionGuide option={selectedOption} />
          ) : selectedOption.guide?.lines?.length ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
              <p className="font-medium text-slate-800">
                {selectedOption.guide.routeLabel ?? "Option guide"}
              </p>
              <ul className="mt-1 list-disc space-y-1 pl-5">
                {selectedOption.guide.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
              <p className="font-medium text-slate-800">Option guide</p>
              <p className="mt-1">
                {needsCarryForward
                  ? "This option carries forward previous results. Previous results are needed."
                  : "This option is sat in this series. Previous results are not needed."}
              </p>
            </div>
          )}
          {!optionVisibleToStudents(selectedOption) ? (
            <p className="text-sm text-amber-800">
              The Exams Office must confirm this option before students can register it.
            </p>
          ) : null}
          {studentDisplay ? (
            <StudentCieComponentLists
              optionCode={selectedOption.optionCode}
              components={components}
              showAll={showAllSyllabusComponents}
              onToggleShowAll={() => setShowAllSyllabusComponents((value) => !value)}
            />
          ) : (
            <>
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
                          {` · ${component.kindLabel}`}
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
            </>
          )}
        </div>
      ) : null}

      {needsCarryForward ? (
        <div className="space-y-2 rounded-lg border border-slate-200 p-3">
          <p className="text-sm font-medium text-slate-800">Previous results</p>
          <p className="text-xs text-slate-600">Do you have previous results?</p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="cie-previous-results"
              checked={hasPreviousResults === "yes"}
              onChange={() => setHasPreviousResults("yes")}
            />
            Yes
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="radio"
              name="cie-previous-results"
              checked={hasPreviousResults === "no"}
              onChange={() => setHasPreviousResults("no")}
            />
            No
          </label>
          {hasPreviousResults === "no" ? (
            <p className="text-sm text-amber-800">
              This option needs previous results. Choose an option that does not carry forward.
            </p>
          ) : null}
        </div>
      ) : null}

      {needsCarryForward && hasPreviousResults === "yes" ? (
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
            <p className="text-sm text-amber-800">
              {schoolError ??
                "This school carry forward needs the Cambridge centre number and this student's CIE candidate number. The Exams Office must fill those in. Students do not enter them for This school."}
            </p>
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
          disabled={
            submitting ||
            !optionCode ||
            (needsCarryForward && hasPreviousResults !== "yes") ||
            (needsCarryForward && carrySource === "INTERNAL" && !schoolReady) ||
            Boolean(selectedOption && !candidateId && !optionVisibleToStudents(selectedOption))
          }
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
