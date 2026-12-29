import { prisma } from "@/lib/prisma";
import { STAGE_CODE_OPTIONS } from "@/lib/registrations/stage-labels";
import { isCieExamBoard } from "@/lib/exam-boards/branch";
import { listCieOptionsForSeries } from "@/lib/cie/catalog";

export type CieOptionFeeSyncRow = {
  optionId: string;
  syllabusCode: string;
  syllabusTitle: string | null;
  optionCode: string;
  subjectId: string | null;
  qualificationId: string;
};

export async function getCieOptionsForRegistrationWindowFees(
  registrationWindowId: string,
): Promise<{
  window: { id: string; examBoardId: string; examSeriesId: string };
  options: CieOptionFeeSyncRow[];
}> {
  const window = await prisma.registrationWindow.findUnique({
    where: { id: registrationWindowId },
    select: {
      id: true,
      examBoardId: true,
      examSeriesId: true,
      examBoard: { select: { code: true, name: true } },
    },
  });
  if (!window) throw new Error("Registration window not found");
  if (!isCieExamBoard(window.examBoard.code, window.examBoard.name)) {
    throw new Error("CIE option fee rules apply only to Cambridge windows");
  }

  const catalogue = await listCieOptionsForSeries(window.examSeriesId, true);
  const subjectIds = [...new Set(catalogue.map((row) => row.subjectId).filter(Boolean))] as string[];
  const subjects = subjectIds.length
    ? await prisma.subject.findMany({
        where: { id: { in: subjectIds } },
        select: { id: true, qualificationId: true },
      })
    : [];
  const qualificationBySubject = new Map(subjects.map((row) => [row.id, row.qualificationId]));

  const fallbackQualification = await prisma.qualification.findFirst({
    where: { examBoardId: window.examBoardId },
    select: { id: true },
    orderBy: { name: "asc" },
  });

  const options: CieOptionFeeSyncRow[] = [];
  for (const option of catalogue) {
    const qualificationId =
      (option.subjectId ? qualificationBySubject.get(option.subjectId) : null) ??
      fallbackQualification?.id;
    if (!qualificationId) continue;
    options.push({
      optionId: option.id,
      syllabusCode: option.syllabusCode,
      syllabusTitle: option.syllabusTitle,
      optionCode: option.optionCode,
      subjectId: option.subjectId,
      qualificationId,
    });
  }

  return {
    window: {
      id: window.id,
      examBoardId: window.examBoardId,
      examSeriesId: window.examSeriesId,
    },
    options,
  };
}

/** Ensure every series CIE option has NORMAL / LATE / HIGH_LATE fee rules. Defaults: £0. */
export async function syncSeriesCieOptionFeeRules(
  registrationWindowId: string,
  createdByUserId: string,
): Promise<{ created: number; options: number; alreadyPresent: number }> {
  const { window, options } = await getCieOptionsForRegistrationWindowFees(registrationWindowId);
  if (options.length === 0) {
    return { created: 0, options: 0, alreadyPresent: 0 };
  }

  const existing = await prisma.feeRule.findMany({
    where: {
      registrationWindowId,
      cieOptionCode: { not: null },
    },
    select: { cieSyllabusCode: true, cieOptionCode: true, entryType: true },
  });
  const existingKeys = new Set(
    existing
      .filter((row) => row.cieSyllabusCode && row.cieOptionCode)
      .map((row) => `${row.cieSyllabusCode}:${row.cieOptionCode}:${row.entryType}`),
  );

  const toCreate: Array<{
    registrationWindowId: string;
    examBoardId: string;
    examSeriesId: string;
    qualificationId: string;
    subjectId: string | null;
    paperId: null;
    examSessionId: null;
    cieSyllabusCode: string;
    cieOptionCode: string;
    cieSyllabusOptionId: string;
    entryType: "NORMAL" | "LATE" | "HIGH_LATE";
    costCurrency: "GBP";
    costAmount: number;
    exchangeRateToCny: null;
    markupType: "MANUAL";
    markupValue: null;
    salesCurrency: "GBP";
    salesAmount: number;
    isActive: boolean;
    createdByUserId: string;
  }> = [];

  for (const option of options) {
    for (const stage of STAGE_CODE_OPTIONS) {
      const key = `${option.syllabusCode}:${option.optionCode}:${stage.value}`;
      if (existingKeys.has(key)) continue;
      toCreate.push({
        registrationWindowId: window.id,
        examBoardId: window.examBoardId,
        examSeriesId: window.examSeriesId,
        qualificationId: option.qualificationId,
        subjectId: option.subjectId,
        paperId: null,
        examSessionId: null,
        cieSyllabusCode: option.syllabusCode,
        cieOptionCode: option.optionCode,
        cieSyllabusOptionId: option.optionId,
        entryType: stage.value,
        costCurrency: "GBP",
        costAmount: 0,
        exchangeRateToCny: null,
        markupType: "MANUAL",
        markupValue: null,
        salesCurrency: "GBP",
        salesAmount: 0,
        isActive: true,
        createdByUserId,
      });
    }
  }

  if (toCreate.length > 0) {
    await prisma.feeRule.createMany({ data: toCreate });
  }

  const expected = options.length * STAGE_CODE_OPTIONS.length;
  return {
    created: toCreate.length,
    options: options.length,
    alreadyPresent: expected - toCreate.length,
  };
}

export async function prefillCieOptionFeeRules(params: {
  registrationWindowId: string;
  syllabusCode?: string | null;
  stages: Record<
    "NORMAL" | "LATE" | "HIGH_LATE",
    { costAmount: number; salesAmount: number }
  >;
}): Promise<{ updated: number; options: number }> {
  const syllabus = params.syllabusCode?.trim().toUpperCase() || null;
  const rules = await prisma.feeRule.findMany({
    where: {
      registrationWindowId: params.registrationWindowId,
      cieOptionCode: { not: null },
      ...(syllabus ? { cieSyllabusCode: syllabus } : {}),
    },
    select: { id: true, entryType: true, cieSyllabusCode: true, cieOptionCode: true },
  });

  let updated = 0;
  const optionKeys = new Set<string>();
  for (const rule of rules) {
    const stage = params.stages[rule.entryType];
    if (!stage) continue;
    optionKeys.add(`${rule.cieSyllabusCode}:${rule.cieOptionCode}`);
    await prisma.feeRule.update({
      where: { id: rule.id },
      data: {
        costCurrency: "GBP",
        costAmount: stage.costAmount,
        markupType: "MANUAL",
        markupValue: null,
        salesCurrency: "GBP",
        salesAmount: stage.salesAmount,
        exchangeRateToCny: null,
      },
    });
    updated += 1;
  }

  return { updated, options: optionKeys.size };
}
