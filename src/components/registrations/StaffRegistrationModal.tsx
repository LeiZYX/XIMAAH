"use client";

import { useEffect, useMemo, useState } from "react";
import {
  RegistrationWindowSelectorFields,
  useRegistrationWindowSelector,
} from "@/components/registrations/RegistrationWindowSelector";
import {
  BillingPreviewPanel,
  type BillingPreviewLine,
} from "@/components/registrations/BillingPreviewPanel";
import { CandidateRegistrationFeeSection } from "@/components/registrations/CandidateRegistrationFeeSection";
import {
  DEFAULT_FEE_STATEMENT_DISPLAY_CURRENCY,
  type FeeStatementDisplayCurrencyOption,
} from "@/lib/fees/display-currency";
import { RegistrationExamBoardIdentitySection } from "@/components/registrations/RegistrationExamBoardIdentitySection";
import {
  EXAM_SESSION_PREVIEW_LIMIT,
  EXAM_SESSION_SEARCH_LIMIT,
  formatExamSessionOptionLabel,
  limitExamSessions,
  type ExamSessionSearchable,
} from "@/lib/exam-session-search";
import {
  logRegistrationSubmitPayload,
  readSubmitErrorMessage,
} from "@/lib/registrations/submit-response";
import { CieOptionRegistrationForm } from "@/components/registrations/CieOptionRegistrationForm";
import { isCieExamBoard } from "@/lib/exam-boards/branch";

interface CandidateOption {
  id: string;
  englishName: string;
  assessmentHubCandidateNumber: string;
  studentNumber: string | null;
  grade: string | null;
  className: string | null;
}

interface ExamSessionOption extends ExamSessionSearchable {
  id: string;
}

export type StaffRegistrationMode = "assisted" | "office-only";

interface StaffRegistrationModalProps {
  mode: StaffRegistrationMode;
  title: string;
  submitLabel: string;
  apiPath: string;
  candidateType?: "INTERNAL" | "EXTERNAL";
  candidateDetailBasePath: string;
  onClose: () => void;
  onSubmitted: (result: { workspaceId?: string }) => void;
}

export function StaffRegistrationModal({
  mode,
  title,
  submitLabel,
  apiPath,
  candidateType = "INTERNAL",
  candidateDetailBasePath,
  onClose,
  onSubmitted,
}: StaffRegistrationModalProps) {
  const isOfficeOnly = mode === "office-only";
  const [candidateQuery, setCandidateQuery] = useState("");
  const [candidates, setCandidates] = useState<CandidateOption[]>([]);
  const [candidatesLoading, setCandidatesLoading] = useState(false);
  const [selectedCandidate, setSelectedCandidate] = useState<CandidateOption | null>(null);
  const windowSelector = useRegistrationWindowSelector({
    scope: isOfficeOnly ? "office-only" : "assisted",
  });
  const registrationWindowId = windowSelector.registrationWindowId;
  const selectedWindow = windowSelector.selectedWindow as {
    id: string;
    examSeries: { id: string; name: string; year: number };
    examBoard: { id: string; name: string; code?: string };
  } | null;
  const isCieWindow = Boolean(
    selectedWindow &&
      isCieExamBoard(selectedWindow.examBoard.code ?? "", selectedWindow.examBoard.name),
  );
  const [subjectFilter, setSubjectFilter] = useState("");
  const [sessionQuery, setSessionQuery] = useState("");
  const [sessions, setSessions] = useState<ExamSessionOption[]>([]);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [reason, setReason] = useState("");
  const [includeCandidateRegistrationFee, setIncludeCandidateRegistrationFee] = useState(false);
  const [candidateRegistrationFeeReason, setCandidateRegistrationFeeReason] = useState("");
  const [displayCurrency, setDisplayCurrency] = useState<FeeStatementDisplayCurrencyOption>(
    DEFAULT_FEE_STATEMENT_DISPLAY_CURRENCY,
  );
  const [billingPreviewLines, setBillingPreviewLines] = useState<BillingPreviewLine[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  useEffect(() => {
    if (candidateQuery.trim().length < 2) {
      setCandidates([]);
      return;
    }
    const handle = window.setTimeout(() => {
      setCandidatesLoading(true);
      const params = new URLSearchParams({
        q: candidateQuery.trim(),
        candidateType,
      });
      fetch(`/api/candidates/search?${params.toString()}`)
        .then((r) => r.json())
        .then((data) => setCandidates(Array.isArray(data) ? data : []))
        .catch(() => setCandidates([]))
        .finally(() => setCandidatesLoading(false));
    }, 250);
    return () => window.clearTimeout(handle);
  }, [candidateQuery, candidateType]);

  useEffect(() => {
    if (!selectedWindow) {
      setSessions([]);
      return;
    }
    const handle = window.setTimeout(() => {
      setSessionsLoading(true);
      const params = new URLSearchParams({ examSeriesId: selectedWindow.examSeries.id });
      const q = sessionQuery.trim();
      if (q) {
        params.set("q", q);
        params.set("limit", String(EXAM_SESSION_SEARCH_LIMIT));
      } else {
        params.set("limit", String(EXAM_SESSION_PREVIEW_LIMIT));
      }
      fetch(`/api/exam-sessions?${params.toString()}`)
        .then((r) => r.json())
        .then((data) => setSessions(Array.isArray(data) ? data : []))
        .catch(() => setSessions([]))
        .finally(() => setSessionsLoading(false));
    }, 250);
    return () => window.clearTimeout(handle);
  }, [selectedWindow, sessionQuery]);

  const visibleSessions = useMemo(() => {
    const { items } = limitExamSessions(sessions, sessionQuery);
    if (!subjectFilter.trim()) return items;
    const filter = subjectFilter.trim().toLowerCase();
    return items.filter((session) =>
      session.paper.subject.name.toLowerCase().includes(filter),
    );
  }, [sessions, sessionQuery, subjectFilter]);

  useEffect(() => {
    if (!registrationWindowId) {
      setBillingPreviewLines([]);
      return;
    }

    let cancelled = false;
    fetch("/api/registrations/billing-preview", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        registrationWindowId,
        examSessionIds: selectedSessionIds,
        includeCandidateRegistrationFee,
      }),
    })
      .then((response) => response.json())
      .then((data) => {
        if (!cancelled) {
          setBillingPreviewLines(Array.isArray(data.lines) ? data.lines : []);
        }
      })
      .catch(() => {
        if (!cancelled) setBillingPreviewLines([]);
      });

    return () => {
      cancelled = true;
    };
  }, [registrationWindowId, selectedSessionIds, includeCandidateRegistrationFee]);

  function toggleSession(id: string) {
    setSelectedSessionIds((current) =>
      current.includes(id) ? current.filter((value) => value !== id) : [...current, id],
    );
  }

  async function handleSubmit() {
    setError(null);
    setWarning(null);
    if (!selectedCandidate) {
      setError("Please select an internal candidate.");
      return;
    }
    if (!registrationWindowId) {
      setError("Please select a registration window.");
      return;
    }
    if (selectedSessionIds.length === 0) {
      setError("Please select at least one exam session.");
      return;
    }
    if (!reason.trim()) {
      setError("Reason is required.");
      return;
    }
    if (includeCandidateRegistrationFee && !candidateRegistrationFeeReason.trim()) {
      setError("Reason for adding Candidate Registration Fee is required.");
      return;
    }

    setSubmitting(true);
    try {
      const body = {
        candidateId: selectedCandidate.id,
        registrationWindowId,
        examSessionIds: selectedSessionIds,
        reason: reason.trim(),
        includeCandidateRegistrationFee,
        candidateRegistrationFeeReason: candidateRegistrationFeeReason.trim() || undefined,
        ...(isOfficeOnly
          ? {
              registrationType: "RESTRICTED_INTERNAL",
              visibility: "EXAM_OFFICE_ONLY",
              billingScope: "RESTRICTED_BILLING",
              registrationSource: apiPath.includes("/admin/")
                ? "ADMIN_FORCED_INTERNAL"
                : "EO_FORCED_INTERNAL",
            }
          : {}),
      };

      logRegistrationSubmitPayload(isOfficeOnly ? "restricted-internal" : "assisted-internal", body);

      const response = await fetch(apiPath, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!response.ok) {
        throw new Error(await readSubmitErrorMessage(response));
      }
      const data = await response.json().catch(() => ({}));
      if (data.feeWarning) {
        setWarning(String(data.feeWarning));
      }
      onSubmitted({ workspaceId: data.id });
      onClose();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Could not submit");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4">
      <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-6 shadow-xl">
        <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
        {isOfficeOnly ? (
          <p className="mt-1 text-sm text-amber-800">
            Restricted registrations are hidden from students and teachers and excluded from normal exam documents and billing.
          </p>
        ) : (
          <p className="mt-1 text-sm text-slate-600">
            Normal internal registration. The candidate and assigned subject teachers will see this registration in their portals.
          </p>
        )}

        <div className="mt-4 space-y-4">
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Internal candidate search *</span>
            <input
              value={candidateQuery}
              onChange={(e) => setCandidateQuery(e.target.value)}
              placeholder="Name, AH number, or student number"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            {selectedCandidate ? (
              <p className="mt-2 text-sm text-indigo-700">
                Selected: {selectedCandidate.englishName} ({selectedCandidate.assessmentHubCandidateNumber})
                {selectedCandidate.studentNumber ? ` · ${selectedCandidate.studentNumber}` : ""}
              </p>
            ) : null}
            <div className="mt-2 max-h-36 overflow-y-auto rounded-lg border border-slate-200">
              {candidatesLoading ? (
                <p className="px-3 py-2 text-sm text-slate-500">Searching...</p>
              ) : candidates.length === 0 ? (
                <p className="px-3 py-2 text-sm text-slate-500">
                  {candidateQuery.trim().length >= 2 ? "No candidates found." : "Type at least 2 characters."}
                </p>
              ) : (
                candidates.map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => setSelectedCandidate(candidate)}
                    className={`block w-full px-3 py-2 text-left text-sm hover:bg-indigo-50 ${
                      selectedCandidate?.id === candidate.id ? "bg-indigo-50 font-medium text-indigo-800" : ""
                    }`}
                  >
                    {candidate.englishName} · {candidate.assessmentHubCandidateNumber}
                    {candidate.studentNumber ? ` · ${candidate.studentNumber}` : ""}
                  </button>
                ))
              )}
            </div>
          </label>

          <RegistrationWindowSelectorFields
            state={{
              ...windowSelector,
              setRegistrationWindowId: (id) => {
                windowSelector.setRegistrationWindowId(id);
                setSelectedSessionIds([]);
              },
            }}
          />

          <RegistrationExamBoardIdentitySection
            candidateId={selectedCandidate?.id ?? null}
            examBoardId={selectedWindow?.examBoard.id ?? null}
            examBoardName={selectedWindow?.examBoard.name ?? null}
            candidateDetailBasePath={candidateDetailBasePath}
          />

          {isCieWindow && registrationWindowId && selectedCandidate ? (
            <div className="rounded-lg border border-indigo-100 bg-indigo-50/30 p-3">
              <p className="mb-2 text-sm font-medium text-indigo-900">
                Cambridge assisted registration — search a syllabus and choose a combination
              </p>
              <CieOptionRegistrationForm
                registrationWindowId={registrationWindowId}
                candidateId={selectedCandidate.id}
                submitLabel={submitLabel}
                onSuccess={() => {
                  onSubmitted({ workspaceId: undefined });
                  onClose();
                }}
                onError={setError}
              />
            </div>
          ) : null}

          {!isCieWindow ? (
          <>
          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Exam sessions *</span>
            <input
              value={sessionQuery}
              onChange={(e) => setSessionQuery(e.target.value)}
              placeholder="Search by subject, paper code, or title"
              className="mb-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <div className="max-h-48 overflow-y-auto rounded-lg border border-slate-200">
              {sessionsLoading ? (
                <p className="px-3 py-2 text-sm text-slate-500">Loading exam sessions...</p>
              ) : visibleSessions.length === 0 ? (
                <p className="px-3 py-2 text-sm text-slate-500">No exam sessions available.</p>
              ) : (
                visibleSessions.map((session) => (
                  <label
                    key={session.id}
                    className="flex cursor-pointer items-start gap-2 border-b border-slate-100 px-3 py-2 text-sm hover:bg-slate-50"
                  >
                    <input
                      type="checkbox"
                      checked={selectedSessionIds.includes(session.id)}
                      onChange={() => toggleSession(session.id)}
                      className="mt-1"
                    />
                    <span>{formatExamSessionOptionLabel(session)}</span>
                  </label>
                ))
              )}
            </div>
          </label>

          <CandidateRegistrationFeeSection
            examBoardId={selectedWindow?.examBoard.id ?? null}
            examBoardName={selectedWindow?.examBoard.name ?? null}
            registrationWindowId={registrationWindowId || null}
            candidateId={selectedCandidate?.id ?? null}
            savedIncluded={false}
            pendingIncluded={includeCandidateRegistrationFee}
            onPendingIncludedChange={setIncludeCandidateRegistrationFee}
            feeReason={candidateRegistrationFeeReason}
            onFeeReasonChange={setCandidateRegistrationFeeReason}
            displayCurrency={displayCurrency}
            onDisplayCurrencyChange={setDisplayCurrency}
            showDisplayCurrencySelector
            disabled={submitting}
            autoIncludeWhenRequired
          />

          <BillingPreviewPanel
            lines={billingPreviewLines}
            displayCurrency={displayCurrency}
          />

          <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700">Reason *</span>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
          </label>
          </>
          ) : null}
        </div>

        {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
        {warning ? <p className="mt-3 text-sm text-amber-700">{warning}</p> : null}

        {!isCieWindow ? (
        <div className="mt-6 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={submitting} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
          >
            {submitting ? "Submitting..." : submitLabel}
          </button>
        </div>
        ) : (
        <div className="mt-6 flex justify-end">
          <button type="button" onClick={onClose} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">
            Close
          </button>
        </div>
        )}
      </div>
    </div>
  );
}
