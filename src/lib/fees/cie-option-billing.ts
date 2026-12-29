import type { FeeEntryType, FeeStatementDisplayCurrency } from "@/generated/prisma/enums";
import { RegistrationStatus } from "@/generated/prisma/enums";
import { calculateFeeAmounts } from "@/lib/fees/calculate";
import {
  formatCieOptionComponentList,
  formatCieOptionSubjectLabel,
  resolveConfiguredCieOptionFeeRule,
} from "@/lib/fees/cie-option-fees";
import { resolveEntryTypeForRegistration } from "@/lib/fees/match";
import type {
  CalculatedFeeLine,
  ExchangeRateRecord,
  FeeRuleRecord,
  MissingFeeRuleWarning,
} from "@/lib/fees/types";
import { isCieExamBoard } from "@/lib/exam-boards/branch";
import { prisma } from "@/lib/prisma";

const BILLABLE_ASSIGNMENT_STATUSES: RegistrationStatus[] = [
  RegistrationStatus.ACTIVE,
  RegistrationStatus.LOCKED,
];

export async function workspaceIsCie(workspaceId: string): Promise<boolean> {
  const workspace = await prisma.registrationWorkspace.findUnique({
    where: { id: workspaceId },
    select: {
      registrationWindow: {
        select: { examBoard: { select: { code: true, name: true } } },
      },
    },
  });
  if (!workspace) return false;
  return isCieExamBoard(
    workspace.registrationWindow.examBoard.code,
    workspace.registrationWindow.examBoard.name,
  );
}

export async function windowIsCie(registrationWindowId: string): Promise<boolean> {
  const window = await prisma.registrationWindow.findUnique({
    where: { id: registrationWindowId },
    select: { examBoard: { select: { code: true, name: true } } },
  });
  if (!window) return false;
  return isCieExamBoard(window.examBoard.code, window.examBoard.name);
}

async function loadOptionForAssignment(params: {
  examSeriesId: string;
  syllabusCode: string;
  optionCode: string;
}) {
  return prisma.cieSyllabusOption.findUnique({
    where: {
      examSeriesId_syllabusCode_optionCode: {
        examSeriesId: params.examSeriesId,
        syllabusCode: params.syllabusCode,
        optionCode: params.optionCode,
      },
    },
  });
}

export async function loadBillableCieAssignments(workspaceId: string) {
  const workspace = await prisma.registrationWorkspace.findUnique({
    where: { id: workspaceId },
    select: {
      id: true,
      candidateId: true,
      registrationWindowId: true,
      entryType: true,
      isLateRegistration: true,
      registrationWindow: {
        select: {
          examBoardId: true,
          examSeriesId: true,
          examBoard: { select: { code: true, name: true } },
        },
      },
    },
  });
  if (!workspace?.candidateId) return { workspace, assignments: [] as Awaited<ReturnType<typeof loadAssignments>> };

  const assignments = await loadAssignments({
    candidateId: workspace.candidateId,
    registrationWindowId: workspace.registrationWindowId,
    workspaceId: workspace.id,
  });
  return { workspace, assignments };
}

async function loadAssignments(params: {
  candidateId: string;
  registrationWindowId: string;
  workspaceId: string;
}) {
  return prisma.cieEntryAssignment.findMany({
    where: {
      candidateId: params.candidateId,
      registrationWindowId: params.registrationWindowId,
      status: { in: BILLABLE_ASSIGNMENT_STATUSES },
      OR: [
        { registrationWorkspaceId: params.workspaceId },
        { registrationWorkspaceId: null },
      ],
    },
    include: {
      subject: {
        include: { qualification: { select: { id: true, name: true, level: true } } },
      },
    },
    orderBy: [{ syllabusCode: "asc" }, { optionCode: "asc" }],
  });
}

export async function buildCieOptionFeeLinesForWorkspace(
  workspaceId: string,
  displayCurrency: FeeStatementDisplayCurrency,
  options?: {
    entryTypeByAssignmentId?: Record<string, FeeEntryType>;
  },
): Promise<{
  lines: CalculatedFeeLine[];
  exchangeRateSnapshot: number | null;
  warnings: MissingFeeRuleWarning[];
}> {
  const { workspace, assignments } = await loadBillableCieAssignments(workspaceId);
  if (!workspace) {
    return { lines: [], exchangeRateSnapshot: null, warnings: [] };
  }

  const rules = (await prisma.feeRule.findMany({
    where: { registrationWindowId: workspace.registrationWindowId, isActive: true },
  })) as FeeRuleRecord[];
  const exchangeRates: ExchangeRateRecord[] = await prisma.exchangeRate.findMany({
    where: { registrationWindowId: workspace.registrationWindowId },
    orderBy: { effectiveDate: "desc" },
  });

  const lines: CalculatedFeeLine[] = [];
  const warnings: MissingFeeRuleWarning[] = [];
  let exchangeRateSnapshot: number | null = null;

  for (const assignment of assignments) {
    const option = await loadOptionForAssignment({
      examSeriesId: workspace.registrationWindow.examSeriesId,
      syllabusCode: assignment.syllabusCode,
      optionCode: assignment.optionCode,
    });
    let entryType =
      options?.entryTypeByAssignmentId?.[assignment.id] ??
      resolveEntryTypeForRegistration(assignment, workspace);
    if (!options?.entryTypeByAssignmentId?.[assignment.id] && !assignment.feeStageId) {
      const paper = await prisma.studentExamRegistration.findFirst({
        where: {
          candidateId: assignment.candidateId,
          registrationWindowId: assignment.registrationWindowId,
          subjectId: assignment.subjectId,
          status: { in: ["ACTIVE", "LOCKED"] },
        },
        select: { entryType: true, feeStageId: true },
      });
      if (paper?.entryType) entryType = paper.entryType;
    }
    const rule = resolveConfiguredCieOptionFeeRule({
      rules,
      examBoardId: workspace.registrationWindow.examBoardId,
      examSeriesId: workspace.registrationWindow.examSeriesId,
      qualificationId: assignment.subject.qualificationId,
      subjectId: assignment.subjectId,
      syllabusCode: assignment.syllabusCode,
      optionCode: assignment.optionCode,
      entryType,
      exchangeRates,
    });

    const componentList = option
      ? formatCieOptionComponentList(option)
      : "";
    const subjectLabel = formatCieOptionSubjectLabel({
      syllabusCode: assignment.syllabusCode,
      subjectName: assignment.subject.name,
    });

    if (!rule) {
      warnings.push({
        examSessionId: assignment.id,
        subject: subjectLabel,
        paperCode: assignment.optionCode,
        paperTitle: componentList,
        entryType,
      });
      continue;
    }

    const amounts = calculateFeeAmounts(rule, exchangeRates);
    if (exchangeRateSnapshot === null) {
      exchangeRateSnapshot = amounts.exchangeRateGbpToCny;
    }

    lines.push({
      examSessionId: null,
      cieEntryAssignmentId: assignment.id,
      cieSyllabusCodeSnapshot: assignment.syllabusCode,
      cieOptionCodeSnapshot: assignment.optionCode,
      cieComponentListSnapshot: componentList || null,
      examBoardSnapshot: workspace.registrationWindow.examBoard.code,
      qualificationSnapshot: `${assignment.subject.qualification.name} (${assignment.subject.qualification.level})`,
      subjectSnapshot: subjectLabel,
      paperCodeSnapshot: assignment.optionCode,
      paperTitleSnapshot: componentList || assignment.optionCode,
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

  return { lines, exchangeRateSnapshot, warnings };
}

export async function validateCieOptionFees(workspaceId: string): Promise<MissingFeeRuleWarning[]> {
  const { warnings } = await buildCieOptionFeeLinesForWorkspace(workspaceId, "GBP");
  return warnings;
}
