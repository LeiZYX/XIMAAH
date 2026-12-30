"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { CieOptionRow } from "@/components/registrations/CieOptionRegistrationForm";
import {
  cieGuideBestOfBothSelectionValid,
  cieGuideHasNoMatch,
  cieGuideNeedsEoConfirmation,
  cieGuideQuestionNumber,
  nextCieGuideQuestion,
  applyCieGuideDerivedAnswers,
  pruneCieGuideAnswers,
  resolveCieGuideOption,
  type CieGuideAnswers,
  type CieGuideOption,
  type CieGuideQuestionId,
  type CieGuideSeriesContext,
} from "@/lib/cie/registration-guide";
import {
  studentCieEntryRouteLabel,
  studentCieQualificationTypeLabel,
} from "@/lib/cie/student-display";
import { formatCieStudentSessionWhen } from "@/lib/cie/student-display";
import { normalizeComponentCode } from "@/lib/cie/option-match";

type OpenWindow = {
  id: string;
  title: string;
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

function matchesSyllabusQuery(label: string, query: string): boolean {
  const haystack = label.toLowerCase();
  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;
  return tokens.every((token) => haystack.includes(token));
}

function toGuideOption(
  row: CieOptionRow,
  titles: Map<string, string>,
): CieGuideOption {
  const components = (row.components ?? row.componentCodes.map((code) => ({
    code,
    title: null,
    kind: (row.carryForwardComponentCodes ?? []).includes(code)
      ? ("CARRY_FORWARD" as const)
      : (row.otherComponentCodes ?? []).includes(code)
        ? ("OTHER" as const)
        : ("EXAMINATION" as const),
  }))).map((component) => {
    const code = normalizeComponentCode(component.code) || component.code;
    return {
      ...component,
      code,
      title: component.title?.trim() || titles.get(code) || null,
    };
  });
  return {
    optionCode: row.optionCode,
    syllabusCode: row.syllabusCode,
    syllabusTitle: row.syllabusTitle,
    componentCodes: row.componentCodes,
    carryForwardComponentCodes: row.carryForwardComponentCodes,
    otherComponentCodes: row.otherComponentCodes,
    asLevelOnly: row.asLevelOnly,
    derivedRoute: row.derivedRoute,
    allowedPreviousSeries: row.allowedPreviousSeries,
    qualificationLevel: row.qualificationLevel,
    qualificationName: row.qualificationName,
    carryForwardMinRecords: row.carryForwardMinRecords,
    reviewStatus: row.reviewStatus,
    components,
  };
}

export function CieRegistrationGuideModal({
  windows,
  initialWindowId,
  onClose,
  onRegistered,
}: {
  windows: OpenWindow[];
  initialWindowId: string;
  onClose: () => void;
  onRegistered: () => void;
}) {
  const [windowId, setWindowId] = useState(initialWindowId);
  const [options, setOptions] = useState<CieOptionRow[]>([]);
  const [seriesContext, setSeriesContext] = useState<CieGuideSeriesContext>({});
  const [pendingSeries, setPendingSeries] = useState<string[]>([]);
  const [syllabusCode, setSyllabusCode] = useState("");
  const [syllabusQuery, setSyllabusQuery] = useState("");
  const [syllabusOpen, setSyllabusOpen] = useState(false);
  const [answers, setAnswers] = useState<CieGuideAnswers>({});
  const [answerOrder, setAnswerOrder] = useState<CieGuideQuestionId[]>([]);
  const [answerLabels, setAnswerLabels] = useState<Partial<Record<CieGuideQuestionId, string>>>({});
  const [sessions, setSessions] = useState<SyllabusSession[]>([]);
  const [papers, setPapers] = useState<SyllabusPaper[]>([]);
  const [hasPreviousResults, setHasPreviousResults] = useState<"yes" | "no" | "">("");
  const [carrySource, setCarrySource] = useState<"INTERNAL" | "EXTERNAL">("INTERNAL");
  const [externalCentre, setExternalCentre] = useState("");
  const [externalCandidate, setExternalCandidate] = useState("");
  const [schoolReady, setSchoolReady] = useState(true);
  const [schoolError, setSchoolError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const syllabusBoxRef = useRef<HTMLDivElement>(null);

  const dirty =
    Boolean(syllabusCode) ||
    answerOrder.length > 0 ||
    Boolean(answers.fallbackOptionCode) ||
    hasPreviousResults !== "";

  const requestClose = useCallback(() => {
    if (dirty && !window.confirm("Close Registration Guide and discard these answers?")) return;
    onClose();
  }, [dirty, onClose]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [requestClose]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!syllabusBoxRef.current?.contains(event.target as Node)) setSyllabusOpen(false);
    }
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  useEffect(() => {
    if (!windowId) return;
    let cancelled = false;
    fetch(`/api/cie/registrations?registrationWindowId=${encodeURIComponent(windowId)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          options?: CieOptionRow[];
          series?: CieGuideSeriesContext;
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "Failed to load CIE options");
        if (!cancelled) {
          setOptions(data.options ?? []);
          setSeriesContext(data.series ?? {});
          setError(null);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setOptions([]);
          setError(err instanceof Error ? err.message : "Failed to load CIE options");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [windowId]);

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

  const selectedSyllabus = syllabuses.find((row) => row.value === syllabusCode) ?? null;
  const visibleSyllabuses = syllabuses.filter((row) =>
    matchesSyllabusQuery(row.label, syllabusOpen ? syllabusQuery : ""),
  );

  const titleLookup = useMemo(() => {
    const titles = new Map<string, string>();
    for (const paper of papers) {
      const code = normalizeComponentCode(paper.paperCode) || paper.paperCode;
      if (code && paper.paperTitle && !titles.has(code)) titles.set(code, paper.paperTitle);
    }
    for (const session of sessions) {
      const code = normalizeComponentCode(session.paperCode) || session.paperCode;
      if (code && session.paperTitle && !titles.has(code)) titles.set(code, session.paperTitle);
    }
    return titles;
  }, [papers, sessions]);

  const optionsForSyllabus = useMemo(
    () =>
      options
        .filter((row) => row.syllabusCode === syllabusCode)
        .map((row) => toGuideOption(row, titleLookup)),
    [options, syllabusCode, titleLookup],
  );

  const resolvedAnswers = applyCieGuideDerivedAnswers(optionsForSyllabus, answers);
  const question = syllabusCode ? nextCieGuideQuestion(optionsForSyllabus, answers, seriesContext) : null;
  const needsEoConfirmation = syllabusCode
    ? cieGuideNeedsEoConfirmation(optionsForSyllabus, answers, seriesContext)
    : false;
  const noMatch =
    Boolean(syllabusCode) && !loading && cieGuideHasNoMatch(optionsForSyllabus, answers);
  const selectedGuideOption = syllabusCode ? resolveCieGuideOption(optionsForSyllabus, answers) : null;
  const bestOfBothReady =
    !selectedGuideOption ||
    selectedGuideOption.derivedRoute !== "BEST_OF_BOTH" ||
    cieGuideBestOfBothSelectionValid(
      selectedGuideOption,
      resolvedAnswers.previousSeriesList ?? answers.previousSeriesList,
    );
  const selectedOption = options.find(
    (row) =>
      row.syllabusCode === syllabusCode && row.optionCode === selectedGuideOption?.optionCode,
  );
  const needsCarryForward = (selectedOption?.carryForwardComponentCodes ?? []).length > 0;

  useEffect(() => {
    if (!windowId || !syllabusCode) return;
    let cancelled = false;
    const subjectId = options.find((row) => row.syllabusCode === syllabusCode)?.subjectId;
    const params = new URLSearchParams({ registrationWindowId: windowId, syllabusCode });
    if (subjectId) params.set("subjectId", subjectId);
    fetch(`/api/cie/sessions?${params.toString()}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          sessions?: SyllabusSession[];
          papers?: SyllabusPaper[];
          error?: string;
        };
        if (!res.ok) throw new Error(data.error ?? "Failed to load sessions");
        if (!cancelled) {
          setSessions(data.sessions ?? []);
          setPapers(data.papers ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setSessions([]);
          setPapers([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [options, syllabusCode, windowId]);

  useEffect(() => {
    if (!needsCarryForward || !windowId) return;
    fetch(`/api/cie/carry-forward?registrationWindowId=${encodeURIComponent(windowId)}`)
      .then(async (res) => {
        const data = (await res.json()) as {
          schoolReady?: boolean;
          schoolError?: string;
          error?: string;
        };
        if (!res.ok) {
          setSchoolReady(false);
          setSchoolError(data.schoolError ?? data.error ?? "Could not load school centre and candidate number.");
          return;
        }
        setSchoolReady(Boolean(data.schoolReady));
        setSchoolError(data.schoolError ?? null);
      })
      .catch(() => {
        setSchoolReady(false);
        setSchoolError("Could not load school centre and candidate number.");
      });
  }, [needsCarryForward, windowId]);

  function resetSyllabus(nextCode: string) {
    setSyllabusCode(nextCode);
    setAnswers({});
    setAnswerOrder([]);
    setAnswerLabels({});
    setSessions([]);
    setPapers([]);
    setHasPreviousResults("");
    setCarrySource("INTERNAL");
    setExternalCentre("");
    setExternalCandidate("");
    setPendingSeries([]);
    setError(null);
  }

  function commitAnswers(nextAnswers: CieGuideAnswers, id: CieGuideQuestionId, label: string) {
    const pruned = pruneCieGuideAnswers(optionsForSyllabus, nextAnswers, seriesContext);
    setAnswers(pruned);
    setAnswerOrder((current) => {
      const kept = current.filter((item) => pruned[item] != null && item !== id);
      return [...kept, id];
    });
    setAnswerLabels((current) => ({ ...current, [id]: label }));
    setPendingSeries([]);
    setError(null);
  }

  function answerQuestion(id: CieGuideQuestionId, value: string, label: string) {
    commitAnswers({ ...answers, [id]: value, fallbackOptionCode: undefined }, id, label);
  }

  function confirmMultiAnswer(id: CieGuideQuestionId) {
    if (id !== "previousSeriesList" || pendingSeries.length === 0) return;
    const labels = pendingSeries
      .map((value) => question?.choices.find((choice) => choice.value === value)?.label ?? value)
      .join(", ");
    commitAnswers({ ...answers, previousSeriesList: pendingSeries }, id, labels);
  }

  function editAnswer(id: CieGuideQuestionId) {
    const index = answerOrder.indexOf(id);
    if (index < 0) return;
    const kept = answerOrder.slice(0, index);
    const next: CieGuideAnswers = {};
    for (const key of kept) {
      (next as Record<string, unknown>)[key] = answers[key];
    }
    setAnswers(pruneCieGuideAnswers(optionsForSyllabus, next, seriesContext));
    setAnswerOrder(kept);
    setPendingSeries([]);
    setError(null);
  }

  function reviewAnswers() {
    setAnswers({});
    setAnswerOrder([]);
    setAnswerLabels({});
    setPendingSeries([]);
    setHasPreviousResults("");
    setError(null);
  }

  function goBack() {
    if (answers.fallbackOptionCode) {
      setAnswers((current) => ({ ...current, fallbackOptionCode: undefined }));
      return;
    }
    const last = answerOrder[answerOrder.length - 1];
    if (!last) {
      resetSyllabus("");
      setSyllabusQuery("");
      return;
    }
    setAnswerOrder((current) => current.slice(0, -1));
    setAnswers((current) => {
      const next = { ...current };
      delete next[last];
      next.fallbackOptionCode = undefined;
      return next;
    });
    setAnswerLabels((current) => {
      const next = { ...current };
      delete next[last];
      return next;
    });
    setHasPreviousResults("");
  }

  async function submit() {
    if (!windowId || !syllabusCode || !selectedOption || question || needsEoConfirmation || noMatch) {
      return;
    }
    if (needsCarryForward && hasPreviousResults !== "yes") {
      setError(
        hasPreviousResults === "no"
          ? "This option needs previous results. Go back and choose a path that does not carry forward."
          : "Say whether you have previous results before registering this option.",
      );
      return;
    }
    setSubmitting(true);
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
      const res = await fetch("/api/cie/registrations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "register-option",
          registrationWindowId: windowId,
          syllabusCode,
          optionCode: selectedOption.optionCode,
          subjectId: selectedOption.subjectId ?? undefined,
          carryForwardRecords,
        }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Registration failed");
      onRegistered();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Registration failed");
    } finally {
      setSubmitting(false);
    }
  }

  const sessionByCode = useMemo(() => {
    const map = new Map<string, SyllabusSession>();
    for (const session of sessions) {
      const code = normalizeComponentCode(session.paperCode) || session.paperCode;
      if (code && !map.has(code)) map.set(code, session);
    }
    return map;
  }, [sessions]);

  const sitting = (selectedOption?.components ?? []).filter(
    (component) => component.kind === "EXAMINATION" || component.kind === "OTHER" || component.kind === "UNKNOWN",
  );
  const carry = (selectedOption?.components ?? []).filter(
    (component) => component.kind === "CARRY_FORWARD",
  );
  const other = (selectedOption?.components ?? []).filter((component) => component.kind === "OTHER");
  const examination = sitting.filter((component) => component.kind !== "OTHER");

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="cie-registration-guide-title"
    >
      <button
        type="button"
        className="absolute inset-0 bg-slate-900/50"
        aria-label="Close Registration Guide"
        onClick={requestClose}
      />
      <div className="relative flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-2xl ring-1 ring-slate-200 sm:max-h-[88vh]">
        <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 sm:px-5">
          <h2 id="cie-registration-guide-title" className="text-base font-semibold text-slate-900">
            Registration Guide
          </h2>
          <button
            type="button"
            onClick={requestClose}
            aria-label="Close"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100"
          >
            ✕
          </button>
        </div>

        <div className="space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          <label className="block text-sm">
            <span className="mb-1 block text-slate-600">Registration window</span>
            <select
              value={windowId}
              onChange={(event) => {
                setWindowId(event.target.value);
                setLoading(true);
                setOptions([]);
                resetSyllabus("");
                setSyllabusQuery("");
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

          <div ref={syllabusBoxRef} className="block text-sm">
            <span className="mb-1 block text-slate-600">Syllabus</span>
            <input
              type="text"
              role="combobox"
              aria-expanded={syllabusOpen}
              aria-controls="cie-guide-syllabus-listbox"
              placeholder="Search syllabus code or title"
              value={syllabusOpen ? syllabusQuery : selectedSyllabus?.label ?? ""}
              onFocus={() => {
                setSyllabusOpen(true);
                setSyllabusQuery("");
              }}
              onChange={(event) => {
                setSyllabusQuery(event.target.value);
                setSyllabusOpen(true);
              }}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {syllabusOpen ? (
              <ul
                id="cie-guide-syllabus-listbox"
                className="mt-1 max-h-40 overflow-y-auto rounded-lg border border-slate-200 bg-white py-1 shadow-lg"
              >
                {visibleSyllabuses.length === 0 ? (
                  <li className="px-3 py-2 text-sm text-slate-500">No matches</li>
                ) : (
                  visibleSyllabuses.map((row) => (
                    <li key={row.value}>
                      <button
                        type="button"
                        className="w-full px-3 py-2 text-left text-sm hover:bg-indigo-50"
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          resetSyllabus(row.value);
                          setSyllabusQuery(row.label);
                          setSyllabusOpen(false);
                        }}
                      >
                        {row.label}
                      </button>
                    </li>
                  ))
                )}
              </ul>
            ) : null}
          </div>

          {loading ? <p className="text-sm text-slate-600">Loading CIE options…</p> : null}

          {syllabusCode && answerOrder.length > 0 ? (
            <ol className="space-y-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              {answerOrder.map((id, index) => {
                const label = answerLabels[id];
                if (!label) return null;
                return (
                  <li key={id}>
                    <button
                      type="button"
                      onClick={() => editAnswer(id)}
                      className="text-left text-indigo-800 hover:underline"
                    >
                      Question {index + 1}: {label}
                    </button>
                  </li>
                );
              })}
            </ol>
          ) : null}

          {syllabusCode && question ? (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-slate-800">
                Question {cieGuideQuestionNumber(optionsForSyllabus, answers, seriesContext)}: {question.prompt}
              </legend>
              {question.choices.map((choice) => (
                <label key={choice.value} className="flex items-center gap-2 text-sm">
                  <input
                    type={question.multiple ? "checkbox" : "radio"}
                    name={`cie-guide-${question.id}`}
                    checked={
                      question.multiple
                        ? pendingSeries.includes(choice.value)
                        : answers[question.id] === choice.value
                    }
                    onChange={() => {
                      if (question.multiple) {
                        setPendingSeries((current) =>
                          current.includes(choice.value)
                            ? current.filter((value) => value !== choice.value)
                            : [...current, choice.value],
                        );
                        return;
                      }
                      answerQuestion(question.id, choice.value, choice.label);
                    }}
                  />
                  {choice.label}
                </label>
              ))}
              {question.multiple ? (
                <button
                  type="button"
                  disabled={pendingSeries.length === 0}
                  onClick={() => confirmMultiAnswer(question.id)}
                  className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-sm font-medium text-indigo-800 disabled:opacity-50"
                >
                  Continue
                </button>
              ) : null}
            </fieldset>
          ) : null}

          {noMatch ? (
            <div className="space-y-3 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="text-sm text-amber-950">
                No available entry option matches your selections. Please review your answers or
                contact the Exams Officer.
              </p>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={reviewAnswers}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
                >
                  Review Answers
                </button>
                <button
                  type="button"
                  onClick={() => {
                    resetSyllabus("");
                    setSyllabusQuery("");
                  }}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700"
                >
                  Start Again
                </button>
              </div>
            </div>
          ) : null}

          {needsEoConfirmation ? (
            <div className="space-y-2 rounded-lg border border-amber-200 bg-amber-50 p-3">
              <p className="text-sm font-medium text-amber-950">Pending EO Confirmation</p>
              <p className="text-sm text-amber-950">
                More than one entry option still matches your answers. The Exams Office must confirm
                the final Entry Option. This is not a confirmed examination entry yet.
              </p>
            </div>
          ) : null}

          {selectedOption && selectedGuideOption && !question && bestOfBothReady ? (
            <div className="space-y-3">
              <div className="rounded-xl bg-slate-900 p-4 text-white">
                <p className="text-sm text-slate-400">Matched Entry Option</p>
                <p className="mt-2 text-4xl font-semibold tracking-wide">{selectedOption.optionCode}</p>
                <dl className="mt-4 space-y-3 text-sm">
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-400">Exam Board</dt>
                    <dd className="text-right font-medium">Cambridge (CIE)</dd>
                  </div>
                  {seriesContext.name ? (
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-slate-400">Exam Series</dt>
                      <dd className="text-right font-medium">
                        {seriesContext.name}
                        {seriesContext.year ? ` (${seriesContext.year})` : ""}
                      </dd>
                    </div>
                  ) : null}
                  <div className="flex items-start justify-between gap-3">
                    <dt className="text-slate-400">Syllabus</dt>
                    <dd className="text-right font-medium">
                      {selectedOption.syllabusCode}
                      {selectedOption.syllabusTitle ? ` ${selectedOption.syllabusTitle}` : ""}
                    </dd>
                  </div>
                  {studentCieQualificationTypeLabel(
                    selectedOption.qualificationLevel,
                    selectedOption.qualificationName,
                  ) ? (
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-slate-400">Qualification Type</dt>
                      <dd className="text-right font-medium">
                        {answers.qualificationGoal === "AS" || selectedOption.asLevelOnly
                          ? "AS Level only"
                          : studentCieQualificationTypeLabel(
                              selectedOption.qualificationLevel,
                              selectedOption.qualificationName,
                            )}
                      </dd>
                    </div>
                  ) : null}
                  {selectedGuideOption.derivedRoute === "AS_ONLY" ||
                  answers.qualificationGoal === "AS" ||
                  selectedOption.asLevelOnly ? (
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-slate-400">Entry Route</dt>
                      <dd className="text-right font-medium">AS Level only</dd>
                    </div>
                  ) : studentCieEntryRouteLabel({
                      qualificationLevel: selectedOption.qualificationLevel,
                      asLevelOnly: selectedOption.asLevelOnly,
                      derivedRoute: selectedGuideOption.derivedRoute,
                      reviewStatus: selectedOption.reviewStatus,
                    }) ? (
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-slate-400">Entry Route</dt>
                      <dd className="text-right font-medium">
                        {studentCieEntryRouteLabel({
                          qualificationLevel: selectedOption.qualificationLevel,
                          asLevelOnly: selectedOption.asLevelOnly,
                          derivedRoute: selectedGuideOption.derivedRoute,
                          reviewStatus: selectedOption.reviewStatus,
                        })}
                      </dd>
                    </div>
                  ) : null}
                  {answers.tier ? (
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-slate-400">Assessment Tier</dt>
                      <dd className="text-right font-medium">
                        {answers.tier === "CORE" ? "Core" : "Extended"}
                      </dd>
                    </div>
                  ) : null}
                  {answers.practical ? (
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-slate-400">Practical Assessment Method</dt>
                      <dd className="text-right font-medium">
                        {answers.practical === "PRACTICAL_TEST"
                          ? "Practical Test"
                          : "Alternative to Practical"}
                      </dd>
                    </div>
                  ) : null}
                  {examination.length > 0 ? (
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-slate-400">Examination Components</dt>
                      <dd className="text-right font-medium">
                        {examination.map((component) => component.code).join(", ")}
                      </dd>
                    </div>
                  ) : null}
                  {carry.length > 0 ? (
                    <div className="flex items-start justify-between gap-3">
                      <dt className="text-slate-400">Carry Forward</dt>
                      <dd className="text-right font-medium">
                        {(resolvedAnswers.previousSeriesList ?? [resolvedAnswers.previousSeries])
                          .filter(Boolean)
                          .join(", ") || carry.map((component) => component.code).join(", ")}
                      </dd>
                    </div>
                  ) : null}
                </dl>
              </div>
              {examination.length > 0 ? (
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                    Examination Dates
                  </p>
                  <ul className="space-y-1 text-sm text-slate-800">
                    {examination.map((component) => {
                      const session = sessionByCode.get(normalizeComponentCode(component.code));
                      const when = formatCieStudentSessionWhen(session?.date, session?.startTime);
                      return (
                        <li key={component.code}>
                          {component.code}
                          {component.title ? `  ${component.title}` : ""}
                          {when ? <span className="block text-xs text-slate-500">{when}</span> : null}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
              {carry.length > 0 ? (
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                    Carry Forward Requirements
                  </p>
                  <ul className="space-y-1 text-sm text-slate-800">
                    {carry.map((component) => (
                      <li key={component.code}>
                        {component.code}
                        {component.title ? `  ${component.title}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {other.length > 0 ? (
                <div className="rounded-lg border border-slate-200 p-3">
                  <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                    Other assessment
                  </p>
                  <ul className="space-y-1 text-sm text-slate-800">
                    {other.map((component) => (
                      <li key={component.code}>
                        {component.code}
                        {component.title ? `  ${component.title}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}

          {selectedOption && selectedGuideOption && !question && bestOfBothReady && needsCarryForward ? (
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <p className="text-sm font-medium text-slate-800">Previous results</p>
              <p className="text-xs text-slate-600">Do you have previous results?</p>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="cie-guide-previous-results"
                  checked={hasPreviousResults === "yes"}
                  onChange={() => setHasPreviousResults("yes")}
                />
                Yes
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="cie-guide-previous-results"
                  checked={hasPreviousResults === "no"}
                  onChange={() => setHasPreviousResults("no")}
                />
                No
              </label>
              {hasPreviousResults === "no" ? (
                <p className="text-sm text-amber-800">
                  This option needs previous results. Go back and choose a path that does not carry
                  forward.
                </p>
              ) : null}
            </div>
          ) : null}

          {selectedOption && selectedGuideOption && !question && bestOfBothReady && needsCarryForward && hasPreviousResults === "yes" ? (
            <div className="space-y-2 rounded-lg border border-slate-200 p-3">
              <p className="text-sm font-medium text-slate-800">Carry forward</p>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="cie-guide-cf-source"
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
                  name="cie-guide-cf-source"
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
                      onChange={(event) => setExternalCentre(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                  <label className="block text-sm">
                    <span className="mb-1 block text-slate-600">Candidate number</span>
                    <input
                      value={externalCandidate}
                      onChange={(event) => setExternalCandidate(event.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                    />
                  </label>
                </div>
              ) : null}
            </div>
          ) : null}

          {error ? <p className="text-sm text-rose-700">{error}</p> : null}
        </div>

        <div className="flex flex-wrap justify-between gap-2 border-t border-slate-200 px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={goBack}
            disabled={!syllabusCode && answerOrder.length === 0}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Back
          </button>
          <button
            type="button"
            disabled={
              submitting ||
              !selectedOption ||
              Boolean(question) ||
              needsEoConfirmation ||
              noMatch ||
              !bestOfBothReady ||
              (needsCarryForward && hasPreviousResults !== "yes") ||
              (needsCarryForward && carrySource === "INTERNAL" && !schoolReady) ||
              (needsCarryForward &&
                carrySource === "EXTERNAL" &&
                (!externalCentre.trim() || !externalCandidate.trim()))
            }
            onClick={() => void submit()}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {submitting ? "Saving…" : "Register"}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
