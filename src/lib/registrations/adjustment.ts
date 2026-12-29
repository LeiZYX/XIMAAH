import type { UserRole } from "@/generated/prisma/enums";
import {
  RegistrationAuditAction,
  RegistrationStatus,
} from "@/generated/prisma/enums";
import {
  candidateRegistrationSnapshots,
  resolveCandidateForRegistration,
} from "@/lib/candidates/service";
import { prisma } from "@/lib/prisma";
import {
  createRegistrationAuditLog,
  registrationAuditSnapshot,
} from "@/lib/registrations/audit";
import { RegistrationError } from "@/lib/registrations/errors";
import { registrationInclude } from "@/lib/registrations/include";
import {
  ensureRegistrationWorkspace,
} from "@/lib/registrations/workspace";
import type { AdjustmentSummaryPayload } from "@/lib/registrations/workspace-display";
import { appendAdjustmentHistoryBatch } from "@/lib/registrations/adjustment-history";
import type {
  AdjustmentApprovalSnapshot,
  AdjustmentHistorySource,
  AdjustmentStudentReasonLine,
} from "@/lib/registrations/adjustment-history";
import { markFeeStatementsNeedsRegeneration } from "@/lib/fees/statement";
import type { FeeStatementChangeReasonCode } from "@/lib/fees/statement-lifecycle";
import { applyCandidateRegistrationFeeSelection } from "@/lib/fees/candidate-registration-fee";
import { assertStudentCanRegister } from "@/lib/students/archive";
import {
  ensureEdexcelUciAndRegistrationFeeOnSubjectAdd,
  maybeClearEdexcelRegistrationFeeAndUciAfterSubjectRemoval,
} from "@/lib/registrations/edexcel-uci-registration";
import {
  resolveActiveFeeStage,
  resolveEntryTypeForRegistration,
  type RegistrationFeeStageRecord,
} from "@/lib/registrations/fee-stages";
import { isStudentRegistrationPeriodClosed } from "@/lib/registrations/window";
import type {
  BillingScope,
  RegistrationType,
  RegistrationVisibility,
} from "@/generated/prisma/enums";
import {
  postLockAuditActionForRole,
  postLockSourceForRole,
} from "@/lib/registrations/metadata";

export interface PostLockAdjustmentInput {
  reason: string;
  addExamSessionIds?: string[];
  removeRegistrationIds?: string[];
  replacements?: Array<{ registrationId: string; newExamSessionId: string }>;
  includeCandidateRegistrationFee?: boolean;
  candidateRegistrationFeeReason?: string;
  /** When fee stages are no longer active (e.g. window closed), staff must choose the fee stage. */
  entryTypeOverride?: import("@/generated/prisma/enums").FeeEntryType;
  teacherRequestedBy?: { name: string; role: UserRole };
  source?: AdjustmentHistorySource;
  studentReasons?: AdjustmentStudentReasonLine[];
  teacherApproval?: AdjustmentApprovalSnapshot;
  eoApproval?: AdjustmentApprovalSnapshot;
}

function auditActionForRole(
  role: UserRole,
  kind: "ADD" | "REMOVE" | "REPLACE",
): RegistrationAuditAction {
  const prefix = role === "EXAM_OFFICER" ? "EO" : "ADMIN";
  switch (kind) {
    case "ADD":
      return prefix === "EO"
        ? RegistrationAuditAction.EO_ADD_AFTER_LOCK
        : RegistrationAuditAction.ADMIN_ADD_AFTER_LOCK;
    case "REMOVE":
      return prefix === "EO"
        ? RegistrationAuditAction.EO_REMOVE_AFTER_LOCK
        : RegistrationAuditAction.ADMIN_REMOVE_AFTER_LOCK;
    case "REPLACE":
      return prefix === "EO"
        ? RegistrationAuditAction.EO_REPLACE_AFTER_LOCK
        : RegistrationAuditAction.ADMIN_REPLACE_AFTER_LOCK;
  }
}

function examLine(session: {
  paper: { code: string; title: string; subject: { name: string } };
}) {
  return {
    subject: session.paper.subject.name,
    paperCode: session.paper.code,
    paperTitle: session.paper.title,
  };
}

function inheritedRegistrationFields(workspace: {
  registrationType: RegistrationType;
  visibility: RegistrationVisibility;
  billingScope: BillingScope;
  visibleToStudent: boolean;
  visibleToTeacher: boolean;
  visibleInStudentPortal: boolean;
  visibleInTeacherPortal: boolean;
  visibleInStudentDocuments: boolean;
  visibleInStudentBilling: boolean;
}) {
  return {
    registrationType: workspace.registrationType,
    visibility: workspace.visibility,
    billingScope: workspace.billingScope,
    visibleToStudent: workspace.visibleToStudent,
    visibleToTeacher: workspace.visibleToTeacher,
    visibleInStudentPortal: workspace.visibleInStudentPortal,
    visibleInTeacherPortal: workspace.visibleInTeacherPortal,
    visibleInStudentDocuments: workspace.visibleInStudentDocuments,
    visibleInStudentBilling: workspace.visibleInStudentBilling,
  };
}

export async function applyPostLockAdjustment(
  workspaceId: string,
  performedBy: { id: string; role: UserRole },
  input: PostLockAdjustmentInput,
) {
  if (!["ADMIN", "EXAM_OFFICER"].includes(performedBy.role)) {
    throw new RegistrationError("Only Admin or Exam Officer can adjust locked registrations", 403);
  }

  const reason = input.reason?.trim();
  if (!reason) {
    throw new RegistrationError("Adjustment reason is required", 400);
  }

  const workspace = await prisma.registrationWorkspace.findUnique({
    where: { id: workspaceId },
    include: {
      registrationWindow: true,
      lastAdjustedByUser: { select: { name: true } },
      registrations: {
        where: { status: { in: [RegistrationStatus.ACTIVE, RegistrationStatus.LOCKED] } },
        include: registrationInclude,
      },
    },
  });

  if (!workspace) {
    throw new RegistrationError("Registration workspace not found", 404);
  }

  if (!workspace.registrationWindow.postLockAdjustmentEnabled) {
    throw new RegistrationError("Post-lock adjustment is disabled for this registration window", 400);
  }

  if (workspace.registrationType !== "INTERNAL_NORMAL") {
    throw new RegistrationError(
      "Post-lock adjustment only applies to normal internal registrations",
      400,
    );
  }

  const { assertNotCiePaperLevelChange } = await import("@/lib/cie/assert-option-level");
  await assertNotCiePaperLevelChange(workspace.registrationWindowId);

  const registrationNumberBefore = workspace.registrationNumber;
  const confirmationNumberBefore = workspace.confirmationNumber;

  const hasLockedRows = workspace.registrations.some(
    (row) => row.status === RegistrationStatus.LOCKED,
  );
  const windowClosed = workspace.registrationWindow.status === "CLOSED";
  const now = new Date();

  const feeStages = await prisma.registrationFeeStage.findMany({
    where: { registrationWindowId: workspace.registrationWindowId },
    orderBy: { sequence: "asc" },
  });

  if (
    !hasLockedRows &&
    !windowClosed &&
    !isStudentRegistrationPeriodClosed(workspace.registrationWindow, now)
  ) {
    throw new RegistrationError("Adjustments are only allowed for locked registrations", 400);
  }

  const addIds = input.addExamSessionIds ?? [];
  const activeStage = resolveActiveFeeStage(
    feeStages as RegistrationFeeStageRecord[],
    now,
  );
  const addingExams = addIds.length > 0 || (input.replacements?.length ?? 0) > 0;
  if (addingExams && !activeStage && !input.entryTypeOverride) {
    throw new RegistrationError(
      "No active fee stage for this registration window. Select Normal, Late, or High Late for the added exams.",
      400,
    );
  }

  const entryResolution = resolveEntryTypeForRegistration({
    feeStages: feeStages as RegistrationFeeStageRecord[],
    now,
    overrideEntryType: input.entryTypeOverride,
    allowOverride: Boolean(input.entryTypeOverride),
  });

  const candidate = await resolveCandidateForRegistration({
    candidateId: workspace.candidateId ?? undefined,
    studentId: workspace.studentId ?? undefined,
  });
  if (candidate.candidateType !== "INTERNAL") {
    throw new RegistrationError("Post-lock adjustment only applies to internal students", 400);
  }
  const candidateSnaps = candidateRegistrationSnapshots(candidate);

  if (addIds.length > 0 && candidate.candidateType === "INTERNAL" && workspace.studentId) {
    await assertStudentCanRegister(workspace.studentId);
  }

  const removeIds = input.removeRegistrationIds ?? [];
  const replacements = input.replacements ?? [];
  const feeSelectionProvided = input.includeCandidateRegistrationFee !== undefined;
  const feeSelectionChanged =
    feeSelectionProvided &&
    input.includeCandidateRegistrationFee !== workspace.includeCandidateRegistrationFee;

  if (addIds.length === 0 && removeIds.length === 0 && replacements.length === 0 && !feeSelectionChanged) {
    throw new RegistrationError("No changes to apply", 400);
  }

  const summary: AdjustmentSummaryPayload = { added: [], removed: [], replaced: [] };
  const itemSource = postLockSourceForRole(performedBy.role);
  const inherited = inheritedRegistrationFields(workspace);
  const inheritVisibility = inherited.visibility;
  const inheritBilling = inherited.billingScope;

  await prisma.$transaction(async (tx) => {
    for (const registrationId of removeIds) {
      const registration = workspace.registrations.find((row) => row.id === registrationId);
      if (!registration) {
        throw new RegistrationError(`Registration ${registrationId} not found in workspace`, 404);
      }

      const before = registrationAuditSnapshot(registration);
      const updated = await tx.studentExamRegistration.update({
        where: { id: registrationId },
        data: {
          status: RegistrationStatus.CANCELLED,
          cancelledAt: now,
        },
        include: registrationInclude,
      });

      summary.removed.push(examLine(updated.examSession));

      await createRegistrationAuditLog(
        {
          registrationWorkspaceId: workspaceId,
          candidateId: candidate.id,
          studentId: workspace.studentId,
          registrationId,
          examSessionId: registration.examSessionId,
          action: auditActionForRole(performedBy.role, "REMOVE"),
          performedById: performedBy.id,
          performedByRole: performedBy.role,
          reason,
          registrationSource: itemSource,
          visibility: inheritVisibility,
          billingScope: inheritBilling,
          assessmentHubCandidateNumberSnapshot: candidateSnaps.assessmentHubCandidateNumberSnapshot,
          candidateTypeSnapshot: candidateSnaps.candidateTypeSnapshot,
          beforeValue: before,
          afterValue: registrationAuditSnapshot(updated),
          note: `Post-lock adjustment · removed ${examLine(updated.examSession).paperCode}`,
        },
        tx,
      );
    }

    for (const replacement of replacements) {
      const registration = workspace.registrations.find(
        (row) => row.id === replacement.registrationId,
      );
      if (!registration) {
        throw new RegistrationError(
          `Registration ${replacement.registrationId} not found in workspace`,
          404,
        );
      }

      const newSession = await tx.examSession.findUnique({
        where: { id: replacement.newExamSessionId },
        include: {
          paper: { include: { subject: { include: { qualification: true } } } },
          examSeries: true,
        },
      });
      if (!newSession) {
        throw new RegistrationError("Replacement exam session not found", 404);
      }

      const before = registrationAuditSnapshot(registration);
      const cancelled = await tx.studentExamRegistration.update({
        where: { id: registration.id },
        data: { status: RegistrationStatus.CANCELLED, cancelledAt: now },
        include: registrationInclude,
      });

      const created = await tx.studentExamRegistration.create({
        data: {
          candidateId: candidate.id,
          studentId: workspace.studentId,
          registrationWorkspaceId: workspaceId,
          examSessionId: newSession.id,
          registrationWindowId: workspace.registrationWindowId,
          examBoardId: newSession.paper.subject.qualification.examBoardId,
          examSeriesId: newSession.examSeriesId,
          subjectId: newSession.paper.subjectId,
          paperId: newSession.paper.id,
          ...candidateSnaps,
          status: RegistrationStatus.LOCKED,
          lockedAt: registration.lockedAt ?? now,
          registrationSource: itemSource,
          ...inherited,
          addedByUserId: performedBy.id,
          addedByRole: performedBy.role,
          addedAt: now,
          reason,
          entryType: entryResolution.entryType,
          feeStageId: entryResolution.feeStageId,
        },
        include: registrationInclude,
      });

      summary.replaced.push({
        from: examLine(cancelled.examSession),
        to: examLine(created.examSession),
      });

      await createRegistrationAuditLog(
        {
          registrationWorkspaceId: workspaceId,
          candidateId: candidate.id,
          studentId: workspace.studentId,
          registrationId: registration.id,
          examSessionId: registration.examSessionId,
          action: auditActionForRole(performedBy.role, "REPLACE"),
          performedById: performedBy.id,
          performedByRole: performedBy.role,
          reason,
          registrationSource: itemSource,
          visibility: inheritVisibility,
          billingScope: inheritBilling,
          assessmentHubCandidateNumberSnapshot: candidateSnaps.assessmentHubCandidateNumberSnapshot,
          candidateTypeSnapshot: candidateSnaps.candidateTypeSnapshot,
          beforeValue: before,
          afterValue: registrationAuditSnapshot(created),
          note: `Post-lock adjustment · replaced with ${newSession.paper.code}`,
        },
        tx,
      );
    }

    for (const examSessionId of addIds) {
      const session = await tx.examSession.findUnique({
        where: { id: examSessionId },
        include: {
          paper: { include: { subject: { include: { qualification: true } } } },
          examSeries: true,
        },
      });
      if (!session) {
        throw new RegistrationError(`Exam session ${examSessionId} not found`, 404);
      }

      const existing = await tx.studentExamRegistration.findFirst({
        where: {
          examSessionId,
          OR: [
            { candidateId: candidate.id },
            ...(workspace.studentId ? [{ studentId: workspace.studentId }] : []),
          ],
        },
      });
      if (
        existing &&
        (existing.status === RegistrationStatus.ACTIVE ||
          existing.status === RegistrationStatus.LOCKED)
      ) {
        throw new RegistrationError(`Student already registered for session ${examSessionId}`, 409);
      }

      const itemMeta = {
        registrationSource: itemSource,
        ...inherited,
        addedByUserId: performedBy.id,
        addedByRole: performedBy.role,
        addedAt: now,
        reason,
        entryType: entryResolution.entryType,
        feeStageId: entryResolution.feeStageId,
        entryTypeOverridden: entryResolution.entryTypeOverridden,
        entryTypeOverrideReason: entryResolution.entryTypeOverridden ? reason : null,
      };

      const lockedAt = workspace.lockedAt ?? now;
      const row =
        existing?.status === RegistrationStatus.CANCELLED
          ? await tx.studentExamRegistration.update({
              where: { id: existing.id },
              data: {
                candidateId: candidate.id,
                registrationWorkspaceId: workspaceId,
                registrationWindowId: workspace.registrationWindowId,
                examBoardId: session.paper.subject.qualification.examBoardId,
                examSeriesId: session.examSeriesId,
                subjectId: session.paper.subjectId,
                paperId: session.paper.id,
                ...candidateSnaps,
                status: RegistrationStatus.LOCKED,
                lockedAt,
                cancelledAt: null,
                ...itemMeta,
              },
              include: registrationInclude,
            })
          : await tx.studentExamRegistration.create({
              data: {
                candidateId: candidate.id,
                studentId: workspace.studentId,
                registrationWorkspaceId: workspaceId,
                examSessionId,
                registrationWindowId: workspace.registrationWindowId,
                examBoardId: session.paper.subject.qualification.examBoardId,
                examSeriesId: session.examSeriesId,
                subjectId: session.paper.subjectId,
                paperId: session.paper.id,
                ...candidateSnaps,
                status: RegistrationStatus.LOCKED,
                lockedAt,
                ...itemMeta,
              },
              include: registrationInclude,
            });

      summary.added.push(examLine(row.examSession));

      await createRegistrationAuditLog(
        {
          registrationWorkspaceId: workspaceId,
          candidateId: candidate.id,
          studentId: workspace.studentId,
          registrationId: row.id,
          examSessionId,
          action: auditActionForRole(performedBy.role, "ADD"),
          performedById: performedBy.id,
          performedByRole: performedBy.role,
          reason,
          registrationSource: itemSource,
          visibility: inheritVisibility,
          billingScope: inheritBilling,
          assessmentHubCandidateNumberSnapshot: candidateSnaps.assessmentHubCandidateNumberSnapshot,
          candidateTypeSnapshot: candidateSnaps.candidateTypeSnapshot,
          afterValue: registrationAuditSnapshot(row),
          note: `Post-lock adjustment · added ${examLine(row.examSession).paperCode}`,
        },
        tx,
      );
    }

    const performer = await tx.user.findUnique({
      where: { id: performedBy.id },
      select: { name: true },
    });

    const summarySessionId =
      addIds[0] ??
      workspace.registrations.find((row) => removeIds.includes(row.id))?.examSessionId ??
      workspace.registrations[0]?.examSessionId;

    if (summarySessionId) {
      const summaryAuditAction = postLockAuditActionForRole(performedBy.role);
      await createRegistrationAuditLog(
        {
          registrationWorkspaceId: workspaceId,
          candidateId: candidate.id,
          studentId: workspace.studentId,
          examSessionId: summarySessionId,
          action: summaryAuditAction as RegistrationAuditAction,
          performedById: performedBy.id,
          performedByRole: performedBy.role,
          reason,
          registrationSource: itemSource,
          visibility: inheritVisibility,
          billingScope: inheritBilling,
          assessmentHubCandidateNumberSnapshot: candidateSnaps.assessmentHubCandidateNumberSnapshot,
          candidateTypeSnapshot: candidateSnaps.candidateTypeSnapshot,
          afterValue: summary,
          note: "Post-lock adjustment summary",
        },
        tx,
      );
    }

    await tx.registrationWorkspace.update({
      where: { id: workspaceId },
      data: {
        lockedAt: workspace.lockedAt ?? now,
        hasPostLockAdjustment: addIds.length > 0 || removeIds.length > 0 || replacements.length > 0,
        lastAdjustedByUserId: performedBy.id,
        lastAdjustedByRole: performedBy.role,
        lastAdjustedAt: now,
        lastAdjustmentReason: reason,
        lastAdjustmentSummary: appendAdjustmentHistoryBatch(
          workspace.lastAdjustmentSummary,
          {
            adjustedAt: now.toISOString(),
            adjustedByName: performer?.name ?? "",
            adjustedByRole: performedBy.role,
            reason,
            requestedByName: input.teacherRequestedBy?.name,
            requestedByRole: input.teacherRequestedBy?.role,
            source:
              input.source ??
              (input.teacherRequestedBy ? "TEACHER_REQUEST" : "STAFF_DIRECT"),
            studentReasons: input.studentReasons,
            teacherApproval: input.teacherApproval,
            eoApproval: input.eoApproval,
            ...summary,
          },
          {
            lastAdjustedAt: workspace.lastAdjustedAt,
            lastAdjustedByName: workspace.lastAdjustedByUser?.name,
            lastAdjustedByRole: workspace.lastAdjustedByRole,
            lastAdjustmentReason: workspace.lastAdjustmentReason,
          },
        ),
      },
    });

    if (feeSelectionChanged) {
      await applyCandidateRegistrationFeeSelection({
        workspaceId,
        includeCandidateRegistrationFee: input.includeCandidateRegistrationFee!,
        performedBy,
        reason: input.candidateRegistrationFeeReason?.trim() || reason,
        tx,
      });
    }

    if (addIds.length > 0) {
      await ensureEdexcelUciAndRegistrationFeeOnSubjectAdd({
        workspaceId,
        performedBy,
        reason,
        tx,
      });
    }

    if (removeIds.length > 0 || replacements.length > 0) {
      await maybeClearEdexcelRegistrationFeeAndUciAfterSubjectRemoval({
        workspaceId,
        performedBy,
        reason,
        tx,
      });
    }
  });

  const removedRegistrationIds = [
    ...removeIds,
    ...replacements.map((row) => row.registrationId),
  ];
  let withdrawalSummary: string | null = null;
  if (removedRegistrationIds.length > 0) {
    const { recordOfflineWithdrawalRefundsForRemovals, summarizeWithdrawalRefunds } = await import(
      "@/lib/fees/withdrawal-refund"
    );
    const calcs = await recordOfflineWithdrawalRefundsForRemovals({
      workspaceId,
      registrationIds: removedRegistrationIds,
      performedByUserId: performedBy.id,
      now,
    });
    withdrawalSummary = summarizeWithdrawalRefunds(calcs);
  }

  const hasExamChanges = addIds.length > 0 || removeIds.length > 0 || replacements.length > 0;
  if (hasExamChanges || feeSelectionChanged) {
    let reasonCode: FeeStatementChangeReasonCode = "MANUAL_BILLING_ADJUSTMENT";
    if (feeSelectionChanged && !hasExamChanges) {
      reasonCode = input.includeCandidateRegistrationFee
        ? "CANDIDATE_REGISTRATION_FEE_ADDED"
        : "CANDIDATE_REGISTRATION_FEE_REMOVED";
    } else if (replacements.length > 0) {
      reasonCode = "EXAM_REPLACED";
    } else if (addIds.length > 0 && removeIds.length === 0) {
      reasonCode = "EXAM_ADDED";
    } else if (removeIds.length > 0 && addIds.length === 0) {
      reasonCode = "EXAM_REMOVED";
    }

    const noteParts = [reason, withdrawalSummary].filter(Boolean);
    await markFeeStatementsNeedsRegeneration({
      workspaceId,
      reasonCode,
      performedByUserId: performedBy.id,
      note: noteParts.join(" · "),
    });
  }

  if (hasExamChanges) {
    const { queueRegistrationUpdatedNotification } = await import(
      "@/lib/notifications/registration-updated"
    );
    queueRegistrationUpdatedNotification({
      workspaceId,
      summary,
      reason,
      adjustedAtIso: now.toISOString(),
    });
  }

  const { getRegistrationWorkspaceById } = await import("@/lib/registrations/workspace");
  const updated = await getRegistrationWorkspaceById(workspaceId);
  if (
    registrationNumberBefore &&
    updated?.registrationNumber &&
    updated.registrationNumber !== registrationNumberBefore
  ) {
    throw new RegistrationError("Post-lock adjustment must not change the registration number", 500);
  }
  if (
    confirmationNumberBefore &&
    updated?.confirmationNumber &&
    updated.confirmationNumber !== confirmationNumberBefore
  ) {
    throw new RegistrationError("Post-lock adjustment must not change the confirmation number", 500);
  }
  return updated
    ? { ...updated, withdrawalRefundSummary: withdrawalSummary }
    : updated;
}
