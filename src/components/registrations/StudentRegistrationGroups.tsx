"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Card } from "@/components/ui/Card";
import {
  RegistrationPrintButton,
  RegistrationConfirmationPrintModal,
  buildConfirmationPrintData,
} from "@/components/registrations/RegistrationConfirmationPrintModal";
import { AdjustmentHistorySection } from "@/components/registrations/AdjustmentHistorySection";
import { StudentAdjustmentRequestPanel } from "@/components/registrations/StudentAdjustmentRequestPanel";
import { isCieExamBoard } from "@/lib/exam-boards/branch";
import {
  formatWindowRange,
  groupExamsByBoardAndSubject,
  groupRegistrationsByWindow,
  isRegistrationWindowOpen,
  registrationStatusLabel,
  type StudentRegistrationRow,
  windowCardStatusClass,
} from "@/lib/registrations/student-groups";

type LateEntryWindow = {
  id: string;
  title: string;
  status: string;
  studentRegistrationOpenAt: string;
  studentRegistrationCloseAt: string;
  registrationCloseAt: string;
  studentAdjustmentRequestEnabled?: boolean;
  studentAdjustmentRequestCloseAt?: string | null;
  existingWorkspaceId?: string | null;
  examBoard: { id: string; name: string; code: string };
  examSeries: { name: string; year: number };
};

interface StudentRegistrationGroupsProps {
  registrations: StudentRegistrationRow[];
  actionId: string | null;
  onRemove: (id: string) => void;
  onRefresh?: () => void;
  examBoardId?: string;
  examBoardCode?: string;
  sectionId?: string;
  latestCardId?: string;
}

function LateEntryWindowCard({
  window,
  onRefresh,
}: {
  window: LateEntryWindow;
  onRefresh?: () => void;
}) {
  return (
    <Card className="overflow-hidden p-0 ring-2 ring-amber-200 ring-inset">
      <div className="border-b border-slate-100 bg-slate-50/80 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {window.examBoard.name}
            </p>
            <h2 className="text-base font-semibold text-slate-900 sm:text-lg">
              {window.title || window.examSeries.name}
            </h2>
            <p className="text-sm text-slate-600">
              {window.examSeries.name} ({window.examSeries.year})
            </p>
          </div>
          <span className="rounded-full px-3 py-1 text-xs font-semibold text-amber-900 ring-1 ring-inset ring-amber-300 bg-amber-50">
            No exams selected
          </span>
        </div>

        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-slate-500">Registration window</dt>
            <dd className="font-medium text-slate-800">
              {formatWindowRange(window.studentRegistrationOpenAt, window.registrationCloseAt)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Selected exams</dt>
            <dd className="font-medium text-slate-800">0</dd>
          </div>
          <div className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-950">
            Student registration has closed and you have not selected any exams for this window.
            You can still request a late registration (teacher + Exams Office approval required).
          </div>
        </dl>

        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            href="/calendar?view=my"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            View My Calendar
          </Link>
        </div>

        <div className="mt-4">
          <StudentAdjustmentRequestPanel
            workspaceId={window.existingWorkspaceId ?? undefined}
            registrationWindowId={window.id}
            registrations={[]}
            lateEntry
            window={{
              id: window.id,
              title: window.title,
              status: window.status,
              studentRegistrationOpenAt: window.studentRegistrationOpenAt,
              studentRegistrationCloseAt: window.studentRegistrationCloseAt,
              registrationCloseAt: window.registrationCloseAt,
              studentAdjustmentRequestEnabled: window.studentAdjustmentRequestEnabled,
              studentAdjustmentRequestCloseAt: window.studentAdjustmentRequestCloseAt,
            }}
            onSubmitted={() => onRefresh?.()}
          />
        </div>
      </div>
    </Card>
  );
}

function WindowCard({
  group,
  actionId,
  onRemove,
  onRefresh,
}: {
  group: ReturnType<typeof groupRegistrationsByWindow>[number];
  actionId: string | null;
  onRemove: (id: string) => void;
  onRefresh?: () => void;
}) {
  const [expanded, setExpanded] = useState(group.cardStatus === "Open");
  const [printOpen, setPrintOpen] = useState(false);
  const boardGroups = useMemo(
    () => groupExamsByBoardAndSubject(group.registrations),
    [group.registrations],
  );
  const isLocked = group.cardStatus === "Locked";

  return (
    <Card
      className={`overflow-hidden p-0 ${isLocked ? "ring-2 ring-indigo-200 ring-inset" : ""}`}
    >
      {printOpen ? (
        <RegistrationConfirmationPrintModal
          data={{
            ...buildConfirmationPrintData(group, {
              id: group.workspaceId,
              registrationNumber: group.registrationNumber,
              confirmationNumber: group.confirmationNumber,
              hasPostLockAdjustment: group.hasPostLockAdjustment,
              lastAdjustedAt: group.lastAdjustedAt,
              lastAdjustedByUser: group.lastAdjustedByName ? { name: group.lastAdjustedByName } : null,
              lastAdjustedByRole: group.lastAdjustedByRole,
              lastAdjustmentReason: group.lastAdjustmentReason,
              lastAdjustmentSummary: group.lastAdjustmentSummary,
            }),
            postLockAdjustments: group.postLockAdjustments,
            isLateRegistration: group.isLateRegistration,
          }}
          onClose={() => setPrintOpen(false)}
        />
      ) : null}
      <div className="border-b border-slate-100 bg-slate-50/80 px-4 py-4 sm:px-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
              {group.boardSummary}
            </p>
            <h2 className="text-base font-semibold text-slate-900 sm:text-lg">
              {group.window.title || group.examSeries.name}
            </h2>
            <p className="text-sm text-slate-600">
              {group.examSeries.name} ({group.examSeries.year})
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isLocked ? (
              <RegistrationPrintButton onClick={() => setPrintOpen(true)} />
            ) : null}
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ring-1 ring-inset ${windowCardStatusClass(group.cardStatus)}`}
            >
              {group.cardStatus}
            </span>
          </div>
        </div>

        <dl className="mt-4 grid gap-2 text-sm sm:grid-cols-2">
          {group.registrationSource === "EO_ASSISTED" ||
          group.registrationSource === "ADMIN_ASSISTED" ||
          group.isLateRegistration ? (
            <div className="sm:col-span-2 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-indigo-900">
              Registered by Exams Office on behalf of student
              {group.lastAdjustedAt
                ? ` on ${new Date(group.lastAdjustedAt).toLocaleString()}`
                : ""}
              .
            </div>
          ) : null}
          {group.hasPostLockAdjustment && group.lastAdjustedAt && !group.isLateRegistration ? (
            <div className="sm:col-span-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
              This registration was adjusted by the Exams Office on{" "}
              {new Date(group.lastAdjustedAt).toLocaleString()}.
            </div>
          ) : null}
          <div>
            <dt className="text-slate-500">Registration #</dt>
            <dd className="font-medium font-mono text-xs text-slate-800 sm:text-sm">
              {group.registrationNumber ?? "—"}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Registration window</dt>
            <dd className="font-medium text-slate-800">
              {formatWindowRange(group.window.studentRegistrationOpenAt, group.window.registrationCloseAt)}
            </dd>
          </div>
          <div>
            <dt className="text-slate-500">Selected exams</dt>
            <dd className="font-medium text-slate-800">{group.registrations.length}</dd>
          </div>
          <div>
            <dt className="text-slate-500">UCI Number</dt>
            <dd className="font-medium font-mono text-xs text-slate-800 sm:text-sm">
              {group.uciNumber?.trim() || "—"}
            </dd>
          </div>
          <div className="sm:col-span-2">
            <dt className="text-slate-500">Last updated</dt>
            <dd className="font-medium text-slate-800">
              {new Date(group.lastUpdatedAt).toLocaleString()}
            </dd>
          </div>
          {group.candidateRegistrationFee ? (
            <div className="sm:col-span-2 rounded-lg border border-slate-200 bg-white px-3 py-2">
              <dt className="text-slate-500">Registration item</dt>
              <dd className="font-medium text-slate-800">
                {group.candidateRegistrationFee.serviceName}
                {group.candidateRegistrationFee.boardName
                  ? ` · ${group.candidateRegistrationFee.boardName}`
                  : ""}
              </dd>
            </div>
          ) : null}
        </dl>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setExpanded((value) => !value)}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            {expanded ? "Hide Details" : "View Details"}
          </button>
          <Link
            href="/calendar?view=my"
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
          >
            View My Calendar
          </Link>
        </div>
        {isLocked && group.workspaceId ? (
          <div className="mt-4">
            <StudentAdjustmentRequestPanel
              workspaceId={group.workspaceId}
              registrations={group.registrations}
              window={group.window}
              onSubmitted={() => onRefresh?.()}
            />
          </div>
        ) : null}
      </div>

      {expanded ? (
        <div className="space-y-5 px-4 py-4 sm:px-5">
          {boardGroups.map((board) => (
            <div key={board.boardName}>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">{board.boardName}</h3>
              <div className="space-y-3">
                {board.subjects.map((subject) => {
                  const firstExam = subject.exams[0];
                  const isCie = firstExam
                    ? isCieExamBoard(firstExam.examBoard.code, firstExam.examBoard.name)
                    : false;
                  const carryForwardRecords = firstExam?.cieAssignment?.carryForwardRecords ?? [];
                  const optionCode = firstExam?.cieAssignment?.optionCode?.trim() || "";
                  const optionComponentCodes = (firstExam?.cieAssignment?.componentCodes ?? [])
                    .map((code) => code.trim())
                    .filter(Boolean);
                  const optionLabel = optionCode
                    ? optionComponentCodes.length > 0
                      ? `${optionCode} · ${optionComponentCodes.join(", ")}`
                      : optionCode
                    : "";
                  const withdrawExam = subject.exams.find(
                    (exam) =>
                      exam.status === "ACTIVE" && isRegistrationWindowOpen(exam.registrationWindow),
                  );
                  const syllabusLabel = firstExam
                    ? `${firstExam.cieAssignment?.syllabusCode ?? firstExam.subject.code} — ${firstExam.subject.name}`
                    : subject.subjectName;

                  return (
                  <div key={subject.subjectName}>
                    {isCie ? (
                      <div className="mb-2 flex flex-wrap items-start justify-between gap-2">
                        <div className="space-y-1">
                          <p className="text-sm font-medium text-slate-800">{syllabusLabel}</p>
                          {optionLabel ? (
                            <p className="text-sm font-medium text-slate-800">{optionLabel}</p>
                          ) : null}
                          {carryForwardRecords.length > 0 ? (
                            <p className="text-xs text-slate-600">
                              Carry forward:{" "}
                              {carryForwardRecords
                                .map((record) =>
                                  record.sourceType === "INTERNAL"
                                    ? `This school (${record.verificationStatus.toLowerCase()})`
                                    : `${record.previousCentreNumber}/${record.previousCandidateNumber} (${record.verificationStatus.toLowerCase()})`,
                                )
                                .join(", ")}
                            </p>
                          ) : null}
                        </div>
                        {withdrawExam ? (
                          <button
                            type="button"
                            disabled={actionId === withdrawExam.id}
                            onClick={() => onRemove(withdrawExam.id)}
                            className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            Withdraw
                          </button>
                        ) : null}
                      </div>
                    ) : (
                    <p className="mb-1 text-xs font-medium uppercase tracking-wide text-slate-500">
                      {subject.subjectName}
                    </p>
                    )}
                    <ul className="space-y-2">
                      {subject.exams.map((exam) => {
                        const editable =
                          exam.status === "ACTIVE" &&
                          isRegistrationWindowOpen(exam.registrationWindow);

                        return (
                          <li
                            key={exam.id}
                            className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5"
                          >
                            <div>
                              <p className="font-medium text-slate-900">
                                {exam.paper.code}
                                {exam.paper.title ? ` · ${exam.paper.title}` : ""}
                              </p>
                              <p className="text-sm text-slate-600">
                                {exam.examSession.date.slice(0, 10)}
                                {exam.examSession.startTime
                                  ? ` · ${exam.examSession.startTime}`
                                  : ""}
                              </p>
                              {!isCie || exam.status !== "ACTIVE" ? (
                                <p className="mt-1 text-xs text-slate-500">
                                  {registrationStatusLabel(exam.status)}
                                </p>
                              ) : null}
                            </div>
                            {editable && !isCie ? (
                              <button
                                type="button"
                                disabled={actionId === exam.id}
                                onClick={() => onRemove(exam.id)}
                                className="shrink-0 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                              >
                                Remove
                              </button>
                            ) : null}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                  );
                })}
              </div>
            </div>
          ))}
          {group.candidateRegistrationFee ? (
            <div>
              <h3 className="mb-2 text-sm font-semibold text-slate-800">Additional Services</h3>
              <ul className="space-y-2">
                <li className="flex flex-wrap items-start justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
                  <div>
                    <p className="font-medium text-slate-900">
                      {group.candidateRegistrationFee.serviceName}
                    </p>
                    <p className="text-sm text-slate-600">
                      {group.candidateRegistrationFee.boardName}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      {isLocked ? "Locked after deadline" : "Selected"}
                    </p>
                  </div>
                </li>
              </ul>
            </div>
          ) : null}
          <AdjustmentHistorySection
            batches={group.postLockAdjustments}
            lastAdjustmentSummary={group.lastAdjustmentSummary}
            hasPostLockAdjustment={group.hasPostLockAdjustment}
          />
        </div>
      ) : null}
    </Card>
  );
}

export function StudentRegistrationGroups({
  registrations,
  actionId,
  onRemove,
  onRefresh,
  examBoardId,
  examBoardCode,
  sectionId,
  latestCardId,
}: StudentRegistrationGroupsProps) {
  const boardRegistrations = useMemo(() => {
    if (!examBoardId && !examBoardCode) return registrations;
    return registrations.filter((row) => {
      if (examBoardId && (row.examBoard.id === examBoardId || row.examBoardId === examBoardId)) {
        return true;
      }
      if (examBoardCode && row.examBoard.code === examBoardCode) return true;
      return false;
    });
  }, [examBoardCode, examBoardId, registrations]);
  const groups = useMemo(
    () => groupRegistrationsByWindow(boardRegistrations),
    [boardRegistrations],
  );
  const [lateEntryWindows, setLateEntryWindows] = useState<LateEntryWindow[]>([]);
  const [lateEntryLoading, setLateEntryLoading] = useState(true);

  const loadLateEntryWindows = useCallback(async () => {
    setLateEntryLoading(true);
    try {
      const response = await fetch("/api/student/adjustment-requests/late-entry-windows");
      const data = response.ok ? await response.json() : [];
      setLateEntryWindows(Array.isArray(data) ? (data as LateEntryWindow[]) : []);
    } catch {
      setLateEntryWindows([]);
    } finally {
      setLateEntryLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLateEntryWindows();
  }, [loadLateEntryWindows, boardRegistrations]);

  function handleRefresh() {
    void loadLateEntryWindows();
    onRefresh?.();
  }

  const boardLateEntryWindows = lateEntryWindows.filter((window) => {
    if (!examBoardId && !examBoardCode) return true;
    if (examBoardId && window.examBoard.id === examBoardId) return true;
    if (examBoardCode && window.examBoard.code === examBoardCode) return true;
    return false;
  });

  const latestGroup =
    groups.find((group) => group.cardStatus === "Open") ?? groups[0] ?? null;

  if (groups.length === 0 && !lateEntryLoading && boardLateEntryWindows.length === 0) {
    return (
      <div id={sectionId} tabIndex={-1} className="scroll-mt-24">
        <Card>
          <p className="text-sm text-slate-600">
            {examBoardId || examBoardCode
              ? "No registrations for this exam board yet."
              : "You have not selected any exams yet. Browse the calendar to add exams during an open registration window."}
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div id={sectionId} tabIndex={-1} className="scroll-mt-24 space-y-5">
      {groups.map((group) => (
        <div
          key={group.windowId}
          id={latestGroup?.windowId === group.windowId ? latestCardId : undefined}
          tabIndex={latestGroup?.windowId === group.windowId && latestCardId ? -1 : undefined}
          className="scroll-mt-24"
        >
          <WindowCard
            group={group}
            actionId={actionId}
            onRemove={onRemove}
            onRefresh={handleRefresh}
          />
        </div>
      ))}
      {boardLateEntryWindows.map((window) => (
        <LateEntryWindowCard key={window.id} window={window} onRefresh={handleRefresh} />
      ))}
    </div>
  );
}
