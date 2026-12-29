import { calculateFeeAmounts } from "@/lib/fees/calculate";
import type { FeeStatementDisplayCurrencyOption } from "@/lib/fees/display-currency";
import { findMatchingFeeRuleWithFallback, resolveEntryTypeForRegistration } from "@/lib/fees/match";
import type { BillingPreviewLine } from "@/components/registrations/BillingPreviewPanel";
import { prisma } from "@/lib/prisma";
import { AUTO_BILLING_SCOPES } from "@/lib/registrations/metadata";

/**
 * Billing preview lists exam entries only.
 * Candidate Registration Fee is owned by CandidateRegistrationFeeSection to avoid duplicate cards.
 */
export async function buildWorkspaceBillingPreview(params: {
  workspaceId: string;
  includeCandidateRegistrationFee: boolean;
  savedCandidateRegistrationFee?: boolean;
}): Promise<BillingPreviewLine[]> {
  void params.includeCandidateRegistrationFee;
  void params.savedCandidateRegistrationFee;

  const workspace = await prisma.registrationWorkspace.findUnique({
    where: { id: params.workspaceId },
    include: {
      registrationWindow: {
        include: { examBoard: { select: { id: true, name: true, code: true } } },
      },
      registrations: {
        where: {
          status: { in: ["ACTIVE", "LOCKED"] },
          registrationType: { notIn: ["RESTRICTED_INTERNAL", "EXTERNAL"] },
          billingScope: { in: [...AUTO_BILLING_SCOPES] },
        },
        include: {
          subject: { select: { name: true, qualificationId: true } },
          paper: { select: { code: true } },
          examBoard: { select: { name: true } },
        },
      },
    },
  });

  if (!workspace) return [];

  const { isCieExamBoard } = await import("@/lib/exam-boards/branch");
  if (
    isCieExamBoard(
      workspace.registrationWindow.examBoard.code,
      workspace.registrationWindow.examBoard.name,
    )
  ) {
    const { buildCieOptionFeeLinesForWorkspace } = await import("@/lib/fees/cie-option-billing");
    const { lines } = await buildCieOptionFeeLinesForWorkspace(params.workspaceId, "BOTH");
    return lines.map((line) => ({
      id: line.cieEntryAssignmentId ?? line.paperCodeSnapshot ?? line.subjectSnapshot ?? "cie",
      kind: "EXAM_ENTRY" as const,
      serviceName: "CIE Option",
      boardName: workspace.registrationWindow.examBoard.name,
      subjectName: line.subjectSnapshot,
      paperCode: [line.cieOptionCodeSnapshot, line.cieComponentListSnapshot]
        .filter(Boolean)
        .join(" · "),
      salesGbp: line.salesGbpAmountSnapshot,
      salesCny: line.salesCnyAmountSnapshot,
      status: "ACTIVE" as const,
    }));
  }

  const rules = await prisma.feeRule.findMany({
    where: { registrationWindowId: workspace.registrationWindowId, isActive: true },
  });
  const exchangeRates = await prisma.exchangeRate.findMany({
    where: { registrationWindowId: workspace.registrationWindowId },
    orderBy: { effectiveDate: "desc" },
  });

  const lines: BillingPreviewLine[] = [];

  for (const reg of workspace.registrations) {
    const entryType = resolveEntryTypeForRegistration(reg, workspace);
    const rule = findMatchingFeeRuleWithFallback(rules, {
      examBoardId: reg.examBoardId,
      examSeriesId: reg.examSeriesId,
      qualificationId: reg.subject.qualificationId,
      subjectId: reg.subjectId,
      paperId: reg.paperId,
      examSessionId: reg.examSessionId,
      entryType,
    });

    let salesGbp = 0;
    let salesCny = 0;
    if (rule) {
      const amounts = calculateFeeAmounts(rule, exchangeRates);
      salesGbp = amounts.salesGbp;
      salesCny = amounts.salesCny;
    }

    lines.push({
      id: reg.id,
      kind: "EXAM_ENTRY",
      serviceName: "Exam Entry",
      boardName: reg.examBoard.name,
      subjectName: reg.subject.name,
      paperCode: reg.paper.code,
      salesGbp,
      salesCny,
      status: "ACTIVE",
    });
  }

  return lines;
}

export async function buildModalBillingPreview(params: {
  registrationWindowId: string;
  examSessionIds: string[];
  includeCandidateRegistrationFee: boolean;
  displayCurrency?: FeeStatementDisplayCurrencyOption;
}): Promise<BillingPreviewLine[]> {
  void params.includeCandidateRegistrationFee;
  void params.displayCurrency;

  if (params.examSessionIds.length === 0) {
    return [];
  }

  const window = await prisma.registrationWindow.findUnique({
    where: { id: params.registrationWindowId },
    include: { examBoard: { select: { id: true, name: true, code: true } } },
  });
  if (!window) return [];

  const [rules, exchangeRates, sessions] = await Promise.all([
    prisma.feeRule.findMany({
      where: { registrationWindowId: params.registrationWindowId, isActive: true },
    }),
    prisma.exchangeRate.findMany({
      where: { registrationWindowId: params.registrationWindowId },
      orderBy: { effectiveDate: "desc" },
    }),
    prisma.examSession.findMany({
      where: { id: { in: params.examSessionIds } },
      include: {
        paper: {
          include: {
            subject: { include: { qualification: true } },
          },
        },
        examSeries: true,
      },
    }),
  ]);

  return sessions.map((session) => {
    const qualificationId = session.paper.subject.qualificationId;
    const rule = findMatchingFeeRuleWithFallback(rules, {
      examBoardId: window.examBoardId,
      examSeriesId: session.examSeriesId,
      qualificationId,
      subjectId: session.paper.subjectId,
      paperId: session.paper.id,
      examSessionId: session.id,
      entryType: "NORMAL",
    });

    let salesGbp = 0;
    let salesCny = 0;
    if (rule) {
      const amounts = calculateFeeAmounts(rule, exchangeRates);
      salesGbp = amounts.salesGbp;
      salesCny = amounts.salesCny;
    }

    return {
      id: session.id,
      kind: "EXAM_ENTRY",
      serviceName: "Exam Entry",
      boardName: window.examBoard.name,
      subjectName: session.paper.subject.name,
      paperCode: session.paper.code,
      salesGbp,
      salesCny,
      status: "PENDING_ADD" as const,
    };
  });
}
