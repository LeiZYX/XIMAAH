import type { FeeEntryType, FeeStatementDisplayCurrency } from "@/generated/prisma/enums";
import { calculateFeeAmounts } from "@/lib/fees/calculate";
import {
  buildCandidateRegistrationFeeLine,
  CANDIDATE_REGISTRATION_FEE_SERVICE_NAME,
  candidateRegistrationFeeWarningMessage,
  loadCandidateRegistrationFeeSchedule,
  previewCandidateRegistrationFee,
  validateCandidateRegistrationFeeForWorkspace,
} from "@/lib/fees/candidate-registration-fee";
import { DEFAULT_FEE_STATEMENT_DISPLAY_CURRENCY } from "@/lib/fees/display-currency";
import { findMatchingFeeRuleWithFallback, resolveEntryTypeForRegistration } from "@/lib/fees/match";
import { roundMoney } from "@/lib/fees/money";
import type {
  CalculatedFeeLine,
  ExchangeRateRecord,
  FeeRuleRecord,
  MissingFeeRuleWarning,
} from "@/lib/fees/types";
import type { Prisma } from "@/generated/prisma/client";
import { Prisma as PrismaRuntime } from "@/generated/prisma/client";
import type { BillingScope } from "@/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { AUTO_BILLING_SCOPES } from "@/lib/registrations/metadata";
import {
  feeStatementStudentVisible,
  isOfficeOnlyRegistrationType,
  normalizeRegistrationType,
  statementKindForRegistrationType,
} from "@/lib/registrations/registration-type";
import { generateFeeStatementNumber } from "@/lib/registrations/numbering";
import { createFeeAuditLog } from "@/lib/fees/audit";
import {
  computeStatementPaymentSplit,
  sumWorkspacePaidGbp,
  statementAmountDueGbp,
} from "@/lib/fees/payment-due";
import { settlementForIssuedOrPaid } from "@/lib/fees/payment-settlement";
import {
  applyPendingRepricePayload,
  isPendingRepricePayload,
  type PendingRepricePayload,
} from "@/lib/fees/pending-reprice";
import { finalizeRevisedFeeStatement } from "@/lib/fees/statement-lifecycle";
import { recordOpenedFeeStatement, recordFeeStatementEvent } from "@/lib/fees/statement-events";
import { queueFeeStatementIssuedNotification } from "@/lib/notifications/fee-statement-issued";

export class FeeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "FeeError";
  }
}

async function assertCieCarryForwardReadyOrThrow(workspaceId: string) {
  const { assertWorkspaceCarryForwardReadyForBilling } = await import("@/lib/cie/carry-forward");
  try {
    await assertWorkspaceCarryForwardReadyForBilling(workspaceId);
  } catch (error) {
    throw new FeeError(error instanceof Error ? error.message : "Carry-forward review is incomplete");
  }
}

/** Ensure workspace.lockedAt is set when registrations are already LOCKED. */
export async function ensureWorkspaceLockedForBilling(workspaceId: string) {
  const workspace = await prisma.registrationWorkspace.findUnique({
    where: { id: workspaceId },
    select: { id: true, lockedAt: true },
  });
  if (!workspace) throw new FeeError("Registration workspace not found");
  if (workspace.lockedAt) return workspace;

  const lockedRegistration = await prisma.studentExamRegistration.findFirst({
    where: {
      registrationWorkspaceId: workspaceId,
      status: "LOCKED",
      lockedAt: { not: null },
    },
    orderBy: { lockedAt: "desc" },
    select: { lockedAt: true },
  });

  if (lockedRegistration?.lockedAt) {
    return prisma.registrationWorkspace.update({
      where: { id: workspaceId },
      data: { lockedAt: lockedRegistration.lockedAt },
      select: { id: true, lockedAt: true },
    });
  }

  const lockedAssignment = await prisma.cieEntryAssignment.findFirst({
    where: {
      registrationWorkspaceId: workspaceId,
      status: "LOCKED",
      lockedAt: { not: null },
    },
    orderBy: { lockedAt: "desc" },
    select: { lockedAt: true },
  });
  if (!lockedAssignment?.lockedAt) {
    throw new FeeError("Registration workspace is not locked");
  }

  return prisma.registrationWorkspace.update({
    where: { id: workspaceId },
    data: { lockedAt: lockedAssignment.lockedAt },
    select: { id: true, lockedAt: true },
  });
}

async function loadQualificationId(subjectId: string): Promise<string> {
  const subject = await prisma.subject.findUnique({
    where: { id: subjectId },
    select: { qualificationId: true },
  });
  if (!subject) throw new FeeError("Subject not found");
  return subject.qualificationId;
}

export async function validateWorkspaceFees(workspaceId: string): Promise<{
  warnings: MissingFeeRuleWarning[];
  canGenerate: boolean;
  candidateRegistrationFeeWarning: string | null;
  candidateRegistrationFeePreview: Awaited<
    ReturnType<typeof previewCandidateRegistrationFee>
  > | null;
  includeCandidateRegistrationFee: boolean;
}> {
  const workspace = await prisma.registrationWorkspace.findUnique({
    where: { id: workspaceId },
    include: {
      registrationWindow: true,
      registrations: {
        where: {
          status: { in: ["ACTIVE", "LOCKED"] },
          ...billableRegistrationFilter(),
        },
        include: {
          subject: { select: { name: true, qualificationId: true } },
          paper: { select: { code: true, title: true } },
        },
      },
    },
  });

  if (!workspace) throw new FeeError("Registration workspace not found");
  await ensureWorkspaceLockedForBilling(workspaceId);
  await assertCieCarryForwardReadyOrThrow(workspaceId);

  const { workspaceIsCie, validateCieOptionFees } = await import("@/lib/fees/cie-option-billing");
  if (await workspaceIsCie(workspaceId)) {
    const warnings = await validateCieOptionFees(workspaceId);
    return {
      warnings,
      canGenerate: warnings.length === 0,
      candidateRegistrationFeeWarning: null,
      candidateRegistrationFeePreview: null,
      includeCandidateRegistrationFee: false,
    };
  }

  const rules = await prisma.feeRule.findMany({
    where: { registrationWindowId: workspace.registrationWindowId, isActive: true },
  });

  const exchangeRates = await prisma.exchangeRate.findMany({
    where: { registrationWindowId: workspace.registrationWindowId },
    orderBy: { effectiveDate: "desc" },
  });

  const warnings: MissingFeeRuleWarning[] = [];

  for (const reg of workspace.registrations) {
    const qualificationId = reg.subject.qualificationId;
    const entryType = resolveEntryTypeForRegistration(reg, workspace);
    const match = findMatchingFeeRuleWithFallback(rules, {
      examBoardId: reg.examBoardId,
      examSeriesId: reg.examSeriesId,
      qualificationId,
      subjectId: reg.subjectId,
      paperId: reg.paperId,
      examSessionId: reg.examSessionId,
      entryType,
    });

    if (!match) {
      warnings.push({
        examSessionId: reg.examSessionId,
        subject: reg.subject.name,
        paperCode: reg.paper.code,
        paperTitle: reg.paper.title,
        entryType,
      });
    } else {
      calculateFeeAmounts(match, exchangeRates);
    }
  }

  const feeValidation = await validateCandidateRegistrationFeeForWorkspace(workspaceId);
  const candidateRegistrationFeeWarning = candidateRegistrationFeeWarningMessage(feeValidation);
  const candidateRegistrationFeePreview = workspace.includeCandidateRegistrationFee
    ? await previewCandidateRegistrationFee(
        workspace.registrationWindow.examBoardId,
        workspace.registrationWindowId,
      )
    : null;

  return {
    warnings,
    canGenerate: warnings.length === 0 && !candidateRegistrationFeeWarning,
    candidateRegistrationFeeWarning,
    candidateRegistrationFeePreview,
    includeCandidateRegistrationFee: workspace.includeCandidateRegistrationFee,
  };
}

export async function buildFeeLinesForWorkspace(
  workspaceId: string,
  displayCurrency: FeeStatementDisplayCurrency = DEFAULT_FEE_STATEMENT_DISPLAY_CURRENCY,
  options?: {
    /** Projected entry types for draft reprice (registration stages not written yet). */
    entryTypeByRegistrationId?: Record<string, FeeEntryType>;
  },
): Promise<{
  lines: CalculatedFeeLine[];
  exchangeRateSnapshot: number | null;
  warnings: MissingFeeRuleWarning[];
}> {
  const workspace = await prisma.registrationWorkspace.findUnique({
    where: { id: workspaceId },
    include: {
      registrationWindow: {
        include: {
          examBoard: { select: { name: true, code: true } },
          examSeries: { select: { name: true, year: true } },
        },
      },
      registrations: {
        where: {
          status: { in: ["ACTIVE", "LOCKED"] },
          ...billableRegistrationFilter(),
        },
        include: {
          subject: {
            include: { qualification: { select: { name: true, level: true } } },
          },
          paper: { select: { code: true, title: true } },
          examBoard: { select: { name: true, code: true } },
        },
      },
    },
  });

  if (!workspace) throw new FeeError("Registration workspace not found");
  await ensureWorkspaceLockedForBilling(workspaceId);
  await assertCieCarryForwardReadyOrThrow(workspaceId);

  const { workspaceIsCie, buildCieOptionFeeLinesForWorkspace } = await import(
    "@/lib/fees/cie-option-billing"
  );
  if (await workspaceIsCie(workspaceId)) {
    return buildCieOptionFeeLinesForWorkspace(workspaceId, displayCurrency);
  }

  const rules = await prisma.feeRule.findMany({
    where: { registrationWindowId: workspace.registrationWindowId, isActive: true },
  });

  const exchangeRates: ExchangeRateRecord[] = await prisma.exchangeRate.findMany({
    where: { registrationWindowId: workspace.registrationWindowId },
    orderBy: { effectiveDate: "desc" },
  });

  const lines: CalculatedFeeLine[] = [];
  const warnings: MissingFeeRuleWarning[] = [];
  let exchangeRateSnapshot: number | null = null;

  for (const reg of workspace.registrations) {
    const qualificationId = reg.subject.qualificationId;
    const entryType =
      options?.entryTypeByRegistrationId?.[reg.id] ??
      resolveEntryTypeForRegistration(reg, workspace);
    const rule = findMatchingFeeRuleWithFallback(rules, {
      examBoardId: reg.examBoardId,
      examSeriesId: reg.examSeriesId,
      qualificationId,
      subjectId: reg.subjectId,
      paperId: reg.paperId,
      examSessionId: reg.examSessionId,
      entryType,
    });

    if (!rule) {
      warnings.push({
        examSessionId: reg.examSessionId,
        subject: reg.subject.name,
        paperCode: reg.paper.code,
        paperTitle: reg.paper.title,
        entryType,
      });
      continue;
    }

    const amounts = calculateFeeAmounts(rule as FeeRuleRecord, exchangeRates);
    if (exchangeRateSnapshot === null) {
      exchangeRateSnapshot = amounts.exchangeRateGbpToCny;
    }

    lines.push({
      examSessionId: reg.examSessionId,
      examBoardSnapshot: reg.examBoard.code,
      qualificationSnapshot: `${reg.subject.qualification.name} (${reg.subject.qualification.level})`,
      subjectSnapshot: reg.subject.name,
      paperCodeSnapshot: reg.paper.code,
      paperTitleSnapshot: reg.paper.title,
      entryTypeSnapshot: entryType,
      costCurrencySnapshot: rule.costCurrency,
      costAmountSnapshot: Number(rule.costAmount),
      exchangeRateSnapshot: amounts.exchangeRateGbpToCny,
      markupTypeSnapshot: rule.markupType,
      markupValueSnapshot: rule.markupValue ? Number(rule.markupValue) : null,
      salesGbpAmountSnapshot: amounts.salesGbp,
      salesCnyAmountSnapshot: amounts.salesCny,
      displayCurrencySnapshot: displayCurrency,
      lineTotalGbp: amounts.salesGbp,
      lineTotalCny: amounts.salesCny,
      quantity: 1,
      feeRuleId: rule.id,
    });
  }

  const { workspaceIsCie: workspaceIsCieForCandidateFee } = await import(
    "@/lib/fees/cie-option-billing"
  );
  const cieWorkspace = await workspaceIsCieForCandidateFee(workspaceId);
  if (workspace.includeCandidateRegistrationFee && !cieWorkspace) {
    const schedule = await loadCandidateRegistrationFeeSchedule(
      workspace.registrationWindow.examBoardId,
    );
    if (!schedule) {
      warnings.push({
        examSessionId: "",
        subject: CANDIDATE_REGISTRATION_FEE_SERVICE_NAME,
        paperCode: "",
        paperTitle: "",
        entryType: "NORMAL",
      });
    } else {
      lines.push(
        buildCandidateRegistrationFeeLine(
          schedule,
          workspace.registrationWindow.examBoard.code,
          exchangeRates,
          displayCurrency,
        ),
      );
      if (exchangeRateSnapshot === null) {
        exchangeRateSnapshot = lines[lines.length - 1]!.exchangeRateSnapshot ?? null;
      }
    }
  }

  return { lines, exchangeRateSnapshot, warnings };
}

export {
  markFeeStatementsNeedsRegeneration,
  loadFeeStatementVersionHistory,
  feeStatementChangeReasonLabel,
  type FeeStatementChangeReasonCode,
} from "@/lib/fees/statement-lifecycle";

export async function generateStatementNumber(registrationWindowId: string): Promise<string> {
  const window = await prisma.registrationWindow.findUnique({
    where: { id: registrationWindowId },
    include: { examBoard: { select: { code: true } }, examSeries: { select: { year: true } } },
  });
  if (!window) throw new FeeError("Registration window not found");

  const prefix = `FS-${window.examBoard.code}-${window.examSeries.year}`;
  const count = await prisma.feeStatement.count({
    where: { registrationWindowId },
  });
  return `${prefix}-${String(count + 1).padStart(5, "0")}`;
}

export async function regenerateRevisedFeeStatement(params: {
  workspaceId: string;
  generatedByUserId: string;
  displayCurrency?: FeeStatementDisplayCurrency;
  repriced?: boolean;
  issue?: boolean;
  entryTypeByRegistrationId?: Record<string, FeeEntryType>;
  pendingRepricePayload?: PendingRepricePayload | null;
}) {
  return generateFeeStatement({
    ...params,
    regenerate: true,
    issue: params.issue ?? true,
  });
}

export async function generateFeeStatement(params: {
  workspaceId: string;
  generatedByUserId: string;
  displayCurrency?: FeeStatementDisplayCurrency;
  issue?: boolean;
  regenerate?: boolean;
  repriced?: boolean;
  entryTypeByRegistrationId?: Record<string, FeeEntryType>;
  pendingRepricePayload?: PendingRepricePayload | null;
}) {
  const {
    workspaceId,
    generatedByUserId,
    displayCurrency = DEFAULT_FEE_STATEMENT_DISPLAY_CURRENCY,
    issue: issueRequested = false,
    regenerate: regenerateRequested = false,
    repriced = false,
    entryTypeByRegistrationId,
    pendingRepricePayload = null,
  } = params;
  let regenerate = regenerateRequested;
  let issue = issueRequested;

  const workspace = await prisma.registrationWorkspace.findUnique({
    where: { id: workspaceId },
    include: {
      candidate: true,
      student: { include: { studentProfile: true } },
      registrationWindow: true,
      registrations: {
        where: {
          status: { in: ["ACTIVE", "LOCKED"] },
          ...billableRegistrationFilter(),
        },
        take: 1,
      },
    },
  });

  if (!workspace) throw new FeeError("Registration workspace not found");
  const registrationType = normalizeRegistrationType(workspace.registrationType);
  if (isOfficeOnlyRegistrationType(registrationType)) {
    throw new FeeError(
      "Restricted and external registrations use a separate fee statement instead of a normal fee statement",
    );
  }
  await ensureWorkspaceLockedForBilling(workspaceId);
  await assertCieCarryForwardReadyOrThrow(workspaceId);

  const existingDraft = await prisma.feeStatement.findFirst({
    where: {
      registrationWorkspaceId: workspaceId,
      status: { in: ["DRAFT", "NEEDS_REGENERATION"] },
    },
  });

  if (existingDraft && !regenerate) {
    if (existingDraft.status === "NEEDS_REGENERATION") {
      throw new FeeError(
        "The fee statement is outdated after a registration change. Use Regenerate Revised Statement.",
      );
    }
    throw new FeeError("A draft fee statement already exists. Issue or regenerate it.");
  }

  const existingIssued = await prisma.feeStatement.findFirst({
    where: {
      registrationWorkspaceId: workspaceId,
      status: { in: ["ISSUED", "PAID"] },
    },
  });

  if (existingIssued && !regenerate) {
    throw new FeeError(
      "An issued fee statement already exists. Use Regenerate Revised Statement.",
    );
  }

  const needsRegenerationStatement = await prisma.feeStatement.findFirst({
    where: {
      registrationWorkspaceId: workspaceId,
      status: "NEEDS_REGENERATION",
    },
    orderBy: { generatedAt: "desc" },
  });

  const onlySuperseded =
    !existingDraft &&
    !existingIssued &&
    !needsRegenerationStatement &&
    (await prisma.feeStatement.findFirst({
      where: {
        registrationWorkspaceId: workspaceId,
        statementKind: "NORMAL",
        status: "REVISED",
      },
      select: { id: true },
    }));
  if (onlySuperseded) {
    regenerate = true;
  }

  const { lines, exchangeRateSnapshot, warnings } = await buildFeeLinesForWorkspace(
    workspaceId,
    displayCurrency,
    entryTypeByRegistrationId ? { entryTypeByRegistrationId } : undefined,
  );

  if (warnings.length > 0) {
    throw new FeeError(
      `Missing fee rules for ${warnings.length} exam(s). Configure fee rules before generating.`,
    );
  }

  if (regenerate && existingDraft && existingDraft.status === "DRAFT" && !existingDraft.issuedAt) {
    await prisma.feeStatementItem.deleteMany({ where: { feeStatementId: existingDraft.id } });
    await prisma.feeStatement.delete({ where: { id: existingDraft.id } });
  }

  const totalGbp = lines.reduce((sum, line) => sum + line.lineTotalGbp, 0);
  const totalCny = lines.reduce((sum, line) => sum + line.lineTotalCny, 0);
  const snapshot = workspace.registrations[0] ?? null;
  const candidate = workspace.candidate;
  const profile = workspace.student?.studentProfile;
  const studentName =
    snapshot?.studentNameSnapshot ??
    candidate?.englishName ??
    workspace.student?.name ??
    "";
  const studentNo =
    snapshot?.studentNoSnapshot ??
    candidate?.studentNumber ??
    profile?.studentNo ??
    candidate?.assessmentHubCandidateNumber ??
    "";
  const grade =
    snapshot?.gradeSnapshot ?? candidate?.grade ?? profile?.currentGrade ?? "";
  const className =
    snapshot?.classNameSnapshot ??
    candidate?.className ??
    profile?.currentClassName ??
    "";
  const email =
    snapshot?.emailSnapshot ??
    candidate?.email ??
    profile?.email ??
    workspace.student?.email ??
    null;
  const assessmentHubCandidateNumber =
    snapshot?.assessmentHubCandidateNumberSnapshot ??
    candidate?.assessmentHubCandidateNumber ??
    null;
  const candidateType =
    snapshot?.candidateTypeSnapshot ?? candidate?.candidateType ?? null;

  const statementNo = await generateFeeStatementNumber(registrationType);
  const statementKind = statementKindForRegistrationType(registrationType);

  const previouslyPaidGbp = await sumWorkspacePaidGbp(workspaceId);
  const paymentSplit = computeStatementPaymentSplit({
    totalGbp,
    totalCny,
    previouslyPaidGbp,
  });

  const pendingOffline = await prisma.offlineWithdrawalRefund.aggregate({
    where: {
      registrationWorkspaceId: workspaceId,
      status: "PENDING_OFFLINE",
    },
    _sum: { creditGbp: true },
  });
  const pendingOfflineCredit = roundMoney(Number(pendingOffline._sum.creditGbp ?? 0));

  const noCashRemoved = await prisma.offlineWithdrawalRefund.aggregate({
    where: {
      registrationWorkspaceId: workspaceId,
      status: "NO_CASH_UNCOLLECTED",
    },
    _sum: { creditGbp: true },
  });
  const noCashRemovedCredit = roundMoney(Number(noCashRemoved._sum.creditGbp ?? 0));

  const noFurtherPaymentDue = issue && paymentSplit.amountDueGbp <= 0;
  const initialStatus = noFurtherPaymentDue ? "PAID" : issue ? "ISSUED" : "DRAFT";
  const initialSettlement = noFurtherPaymentDue
    ? "COVERED"
    : "NONE";
  const basePaymentNotes = noFurtherPaymentDue
    ? previouslyPaidGbp > 0
      ? `No additional payment due. Previous online payments £${paymentSplit.previouslyPaidGbp.toFixed(2)} cover the revised total £${paymentSplit.totalGbp.toFixed(2)}.`
      : `No payment due.`
    : previouslyPaidGbp > 0
      ? `Balance due after previous payment(s) of £${paymentSplit.previouslyPaidGbp.toFixed(2)}. Full fee total £${paymentSplit.totalGbp.toFixed(2)}.`
      : null;
  const offlineNote =
    pendingOfflineCredit > 0
      ? `Offline refund pending £${pendingOfflineCredit.toFixed(2)} (finance processes outside the payment platform).`
      : null;
  const noCashNote =
    noCashRemovedCredit > 0
      ? `Removed subjects not charged £${noCashRemovedCredit.toFixed(2)} (nothing collected — no cash refund).`
      : null;
  const paymentNotes =
    [basePaymentNotes, offlineNote, noCashNote].filter(Boolean).join(" ") || null;

  const statement = await prisma.feeStatement.create({
    data: {
      candidateId: workspace.candidateId ?? candidate?.id ?? null,
      studentId: workspace.studentId,
      registrationWorkspaceId: workspaceId,
      registrationWindowId: workspace.registrationWindowId,
      statementNo,
      statementKind,
      studentVisible: feeStatementStudentVisible(registrationType),
      displayCurrency,
      exchangeRateSnapshot,
      studentNameSnapshot: studentName,
      studentNoSnapshot: studentNo,
      gradeSnapshot: grade,
      classNameSnapshot: className,
      emailSnapshot: email,
      assessmentHubCandidateNumberSnapshot: assessmentHubCandidateNumber,
      candidateTypeSnapshot: candidateType,
      status: initialStatus,
      paymentSettlement: initialSettlement,
      totalGbpAmount: paymentSplit.totalGbp,
      totalCnyAmount: paymentSplit.totalCny,
      previouslyPaidGbpAmount: paymentSplit.previouslyPaidGbp,
      previouslyPaidCnyAmount: paymentSplit.previouslyPaidCny,
      amountDueGbpAmount: paymentSplit.amountDueGbp,
      amountDueCnyAmount: paymentSplit.amountDueCny,
      paymentNotes,
      generatedByUserId,
      issuedAt: issue || noFurtherPaymentDue ? new Date() : null,
      ...(!issue && pendingRepricePayload
        ? {
            pendingRepricePayload: pendingRepricePayload as unknown as Prisma.InputJsonValue,
          }
        : {}),
      items: {
        create: lines.map((line) => mapFeeLineToStatementItemCreate(line)),
      },
    },
    include: {
      items: true,
      registrationWindow: {
        include: {
          examBoard: { select: { name: true, code: true } },
          examSeries: { select: { name: true, year: true } },
        },
      },
    },
  });

  if (regenerate && (issue || noFurtherPaymentDue)) {
    await finalizeRevisedFeeStatement({
      workspaceId,
      newStatementId: statement.id,
      performedByUserId: generatedByUserId,
      registrationWindowId: workspace.registrationWindowId,
    });
  }

  if (issue || noFurtherPaymentDue) {
    await createFeeAuditLog({
      action: "FEE_STATEMENT_ISSUED",
      performedByUserId: generatedByUserId,
      registrationWindowId: workspace.registrationWindowId,
      metadata: {
        statementId: statement.id,
        statementNo: statement.statementNo,
        regenerate,
        previouslyPaidGbp: paymentSplit.previouslyPaidGbp,
        amountDueGbp: paymentSplit.amountDueGbp,
        autoPaidNoDue: noFurtherPaymentDue,
      },
    }).catch((error) => {
      console.error("Fee audit log failed:", error);
    });

    queueFeeStatementIssuedNotification(statement.id);
  }

  await recordOpenedFeeStatement({
    statementId: statement.id,
    statementNo: statement.statementNo,
    actorUserId: generatedByUserId,
    issued: Boolean(issue || noFurtherPaymentDue) && !noFurtherPaymentDue,
    covered: noFurtherPaymentDue,
    regenerated: regenerate,
    repriced,
  }).catch((error) => {
    console.error("Fee statement event log failed:", error);
  });

  return statement;
}

function billableRegistrationFilter(includeManual = false): Prisma.StudentExamRegistrationWhereInput {
  return {
    registrationType: "INTERNAL_NORMAL",
    billingScope: {
      in: includeManual
        ? (["NORMAL_BILLING", "MANUAL_REVIEW"] as BillingScope[])
        : [...AUTO_BILLING_SCOPES],
    },
  };
}

function mapFeeLineToStatementItemCreate(
  line: CalculatedFeeLine,
): Prisma.FeeStatementItemCreateWithoutFeeStatementInput {
  const item: Prisma.FeeStatementItemCreateWithoutFeeStatementInput = {
    serviceType: line.serviceType ?? null,
    feeScheduleVersionSnapshot: line.feeScheduleVersionSnapshot ?? null,
    serviceNameSnapshot: line.serviceNameSnapshot ?? null,
    cieSyllabusCodeSnapshot: line.cieSyllabusCodeSnapshot ?? null,
    cieOptionCodeSnapshot: line.cieOptionCodeSnapshot ?? null,
    cieComponentListSnapshot: line.cieComponentListSnapshot ?? null,
    examBoardSnapshot: line.examBoardSnapshot,
    qualificationSnapshot: line.qualificationSnapshot ?? null,
    subjectSnapshot: line.subjectSnapshot ?? null,
    paperCodeSnapshot: line.paperCodeSnapshot ?? null,
    paperTitleSnapshot: line.paperTitleSnapshot ?? null,
    entryTypeSnapshot: line.entryTypeSnapshot ?? null,
    costCurrencySnapshot: line.costCurrencySnapshot,
    costAmountSnapshot: line.costAmountSnapshot,
    exchangeRateSnapshot: line.exchangeRateSnapshot,
    markupTypeSnapshot: line.markupTypeSnapshot ?? null,
    markupValueSnapshot: line.markupValueSnapshot,
    salesGbpAmountSnapshot: line.salesGbpAmountSnapshot,
    salesCnyAmountSnapshot: line.salesCnyAmountSnapshot,
    displayCurrencySnapshot: line.displayCurrencySnapshot,
    lineTotalGbp: line.lineTotalGbp,
    lineTotalCny: line.lineTotalCny,
    quantity: line.quantity,
  };

  if (line.feeScheduleId) {
    item.feeSchedule = { connect: { id: line.feeScheduleId } };
  }
  if (line.examSessionId) {
    item.examSession = { connect: { id: line.examSessionId } };
  }
  if (line.cieEntryAssignmentId) {
    item.cieEntryAssignment = { connect: { id: line.cieEntryAssignmentId } };
  }

  return item;
}

export async function issueFeeStatement(
  statementId: string,
  options?: { performedByUserId?: string | null },
) {
  const statement = await prisma.feeStatement.findUnique({
    where: { id: statementId },
    include: { items: true },
  });

  if (!statement) throw new FeeError("Fee statement not found");
  if (statement.status === "ISSUED" || statement.status === "PAID") {
    throw new FeeError("Fee statement is already issued");
  }
  if (statement.status === "REVISED" || statement.status === "CANCELLED") {
    throw new FeeError("Cannot issue a revised or cancelled statement");
  }
  if (statement.status === "NEEDS_REGENERATION") {
    throw new FeeError("Cannot issue an outdated statement. Regenerate a revised statement instead.");
  }
  if (statement.items.length === 0) {
    throw new FeeError("Fee statement has no line items");
  }

  if (!statement.registrationWorkspaceId) {
    throw new FeeError("Cannot issue registration fee statement without a workspace");
  }

  const validation = await validateWorkspaceFees(statement.registrationWorkspaceId);
  if (!validation.canGenerate) {
    const parts: string[] = [];
    if (validation.warnings.length > 0) {
      parts.push(`missing fee rules for ${validation.warnings.length} exam(s)`);
    }
    if (validation.candidateRegistrationFeeWarning) {
      parts.push(validation.candidateRegistrationFeeWarning);
    }
    throw new FeeError(`Cannot issue: ${parts.join("; ")}.`);
  }

  const pending = isPendingRepricePayload(statement.pendingRepricePayload)
    ? statement.pendingRepricePayload
    : null;

  if (pending) {
    await prisma.$transaction(async (tx) => {
      await applyPendingRepricePayload(pending, tx);
      await tx.feeStatement.update({
        where: { id: statementId },
        data: { pendingRepricePayload: PrismaRuntime.DbNull },
      });
    });
  }

  const next = settlementForIssuedOrPaid(statementAmountDueGbp(statement));

  const issued = await prisma.feeStatement.update({
    where: { id: statementId },
    data: { status: next.status, paymentSettlement: next.paymentSettlement, issuedAt: new Date() },
    include: {
      items: true,
      registrationWindow: {
        include: {
          examBoard: { select: { name: true, code: true } },
          examSeries: { select: { name: true, year: true } },
        },
      },
    },
  });

  await finalizeRevisedFeeStatement({
    workspaceId: statement.registrationWorkspaceId,
    newStatementId: issued.id,
    performedByUserId: options?.performedByUserId ?? issued.generatedByUserId,
    registrationWindowId: issued.registrationWindowId,
  });

  queueFeeStatementIssuedNotification(issued.id);

  await recordFeeStatementEvent(prisma, {
    feeStatementId: issued.id,
    kind: next.paymentSettlement === "COVERED" ? "COVERED" : "ISSUED",
    actorUserId: options?.performedByUserId ?? issued.generatedByUserId,
    summary:
      next.paymentSettlement === "COVERED"
        ? `No balance due. ${issued.statementNo} marked Paid · Covered`
        : `Issued ${issued.statementNo}`,
  }).catch((error) => {
    console.error("Fee statement event log failed:", error);
  });

  return issued;
}

export async function discardDraftFeeStatement(
  statementId: string,
  options?: { performedByUserId?: string | null },
) {
  const statement = await prisma.feeStatement.findUnique({
    where: { id: statementId },
    select: {
      id: true,
      status: true,
      issuedAt: true,
      statementNo: true,
      registrationWindowId: true,
      registrationWorkspaceId: true,
      pendingRepricePayload: true,
      generatedByUserId: true,
    },
  });

  if (!statement) throw new FeeError("Fee statement not found");
  if (statement.status !== "DRAFT") {
    throw new FeeError("Only draft fee statements can be discarded");
  }
  if (statement.issuedAt) {
    throw new FeeError("Cannot discard a statement that was previously issued");
  }

  // Clear revision pointers that reference this row so delete cannot trip self-FKs.
  await prisma.feeStatement.updateMany({
    where: { revisedFromStatementId: statementId },
    data: { revisedFromStatementId: null },
  });
  await prisma.feeStatement.updateMany({
    where: { revisedToStatementId: statementId },
    data: { revisedToStatementId: null },
  });
  await prisma.feeStatementItem.deleteMany({ where: { feeStatementId: statementId } });
  await prisma.feeStatement.delete({ where: { id: statementId } });

  await createFeeAuditLog({
    action: "FEE_STATEMENT_GENERATED",
    performedByUserId: options?.performedByUserId ?? statement.generatedByUserId,
    registrationWindowId: statement.registrationWindowId,
    note: `Discarded draft ${statement.statementNo}`,
    metadata: {
      discardedStatementId: statement.id,
      statementNo: statement.statementNo,
      workspaceId: statement.registrationWorkspaceId,
      hadPendingReprice: Boolean(statement.pendingRepricePayload),
    },
  }).catch((error) => {
    console.error("Fee audit log failed:", error);
  });

  return { id: statement.id, statementNo: statement.statementNo };
}

export { loadQualificationId };
