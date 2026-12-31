import { prisma } from "@/lib/prisma";
import {
  carryForwardRecordLimits,
  classifyOptionComponent,
  parseComponentCodeList,
  sittingComponentCodes,
} from "@/lib/cie/component-kind";
import { optionVisibleToStudents } from "@/lib/cie/entry-classification";
import { buildCieOptionGuide } from "@/lib/cie/option-guide";
import {
  normalizeComponentCode,
  parseJsonStringArray,
  type CieOptionDef,
} from "@/lib/cie/option-match";
import { isCieExamBoard } from "@/lib/exam-boards/branch";
import { RegistrationError } from "@/lib/registrations/errors";

export type CieOptionComponentMeta = {
  code: string;
  title: string | null;
  duration: string | null;
  weighting: string | null;
  kind: "EXAMINATION" | "CARRY_FORWARD" | "OTHER" | "UNKNOWN";
};

export type CieSyllabusOptionRecord = {
  id: string;
  examBoardId: string;
  examSeriesId: string;
  syllabusCode: string;
  syllabusTitle: string | null;
  optionCode: string;
  componentCodes: string[];
  carryForwardComponentCodes: string[];
  otherComponentCodes: string[];
  officialDescription: string | null;
  carryForwardMinRecords: number;
  carryForwardMaxRecords: number;
  disallowedSyllabusCodes: string[];
  subjectId: string | null;
  notes: string | null;
  active: boolean;
  asLevelOnly: boolean;
  derivedRoute: string;
  reviewStatus: string;
  classificationRuleVersion: string | null;
  classificationSource: string | null;
  classificationSourceVersion: string | null;
  classificationSourceKind: string | null;
  officialComponentSnapshot: unknown;
  allowedPreviousSeries: string[];
  reviewReasons: string[];
  components: CieOptionComponentMeta[];
  guide: ReturnType<typeof buildCieOptionGuide>;
  qualificationLevel?: string | null;
  qualificationName?: string | null;
};

type ComponentLookup = Map<
  string,
  { title: string | null; duration: string | null; weighting: string | null }
>;

function snapshotLookup(snapshot: unknown): ComponentLookup {
  const map: ComponentLookup = new Map();
  if (!snapshot || typeof snapshot !== "object") return map;
  for (const [code, value] of Object.entries(snapshot as Record<string, unknown>)) {
    if (!value || typeof value !== "object") continue;
    const row = value as { title?: string | null; duration?: string | null; weighting?: string | null };
    map.set(normalizeComponentCode(code), {
      title: row.title ?? null,
      duration: row.duration ?? null,
      weighting: row.weighting ?? null,
    });
  }
  return map;
}

function mapOption(
  row: {
    id: string;
    examBoardId: string;
    examSeriesId: string;
    syllabusCode: string;
    syllabusTitle: string | null;
    optionCode: string;
    componentCodes: unknown;
    carryForwardComponentCodes?: unknown;
    otherComponentCodes?: unknown;
    officialDescription?: string | null;
    carryForwardMinRecords?: number | null;
    carryForwardMaxRecords?: number | null;
    disallowedSyllabusCodes: unknown;
    subjectId: string | null;
    notes: string | null;
    active: boolean;
    asLevelOnly?: boolean | null;
    derivedRoute?: string | null;
    reviewStatus?: string | null;
    classificationRuleVersion?: string | null;
    classificationSource?: string | null;
    classificationSourceVersion?: string | null;
    classificationSourceKind?: string | null;
    officialComponentSnapshot?: unknown;
    allowedPreviousSeries?: unknown;
    reviewReasons?: unknown;
  },
  syllabusComponents?: ComponentLookup,
): CieSyllabusOptionRecord {
  const componentCodes = parseJsonStringArray(row.componentCodes).map(normalizeComponentCode);
  const carryForwardComponentCodes = parseComponentCodeList(row.carryForwardComponentCodes);
  const otherComponentCodes = parseComponentCodeList(row.otherComponentCodes);
  const limits = carryForwardRecordLimits({
    carryForwardComponentCodes,
    carryForwardMinRecords: row.carryForwardMinRecords,
    carryForwardMaxRecords: row.carryForwardMaxRecords,
  });
  const snapshot = snapshotLookup(row.officialComponentSnapshot);
  const components: CieOptionComponentMeta[] = componentCodes.map((code) => {
    const official = snapshot.get(code) ?? syllabusComponents?.get(code);
    const kind = classifyOptionComponent(code, {
      carryForwardComponentCodes,
      otherComponentCodes,
    });
    return {
      code,
      title: official?.title ?? null,
      duration: official?.duration ?? null,
      weighting: official?.weighting ?? null,
      kind,
    };
  });
  const allowedPreviousSeries = parseJsonStringArray(row.allowedPreviousSeries);
  const derivedRoute = row.derivedRoute ?? "UNKNOWN";
  return {
    id: row.id,
    examBoardId: row.examBoardId,
    examSeriesId: row.examSeriesId,
    syllabusCode: row.syllabusCode.trim().toUpperCase(),
    syllabusTitle: row.syllabusTitle,
    optionCode: row.optionCode.trim().toUpperCase(),
    componentCodes,
    carryForwardComponentCodes,
    otherComponentCodes,
    officialDescription: row.officialDescription ?? null,
    carryForwardMinRecords: limits.min,
    carryForwardMaxRecords: limits.max,
    disallowedSyllabusCodes: parseJsonStringArray(row.disallowedSyllabusCodes).map((c) =>
      c.trim().toUpperCase(),
    ),
    subjectId: row.subjectId,
    notes: row.notes,
    active: row.active,
    asLevelOnly: Boolean(row.asLevelOnly),
    derivedRoute,
    reviewStatus: row.reviewStatus ?? "NEEDS_REVIEW",
    classificationRuleVersion: row.classificationRuleVersion ?? null,
    classificationSource: row.classificationSource ?? null,
    classificationSourceVersion: row.classificationSourceVersion ?? null,
    classificationSourceKind: row.classificationSourceKind ?? null,
    officialComponentSnapshot: row.officialComponentSnapshot ?? null,
    allowedPreviousSeries,
    reviewReasons: parseJsonStringArray(row.reviewReasons),
    components,
    guide: buildCieOptionGuide({
      route: derivedRoute,
      allowedPreviousSeries,
      components,
    }),
  };
}

async function componentLookupsForSeries(examSeriesId: string) {
  const rows = await prisma.cieSyllabusComponent.findMany({
    where: { examSeriesId },
    select: {
      syllabusCode: true,
      componentCode: true,
      officialTitle: true,
      officialDuration: true,
      officialWeighting: true,
    },
  });
  const bySyllabus = new Map<string, ComponentLookup>();
  for (const row of rows) {
    const syllabus = row.syllabusCode.trim().toUpperCase();
    const lookup = bySyllabus.get(syllabus) ?? new Map();
    lookup.set(normalizeComponentCode(row.componentCode), {
      title: row.officialTitle,
      duration: row.officialDuration,
      weighting: row.officialWeighting,
    });
    bySyllabus.set(syllabus, lookup);
  }
  return bySyllabus;
}

export async function listCieOptionsForSeries(examSeriesId: string, activeOnly = true) {
  const [rows, lookups] = await Promise.all([
    prisma.cieSyllabusOption.findMany({
      where: {
        examSeriesId,
        ...(activeOnly ? { active: true } : {}),
      },
      orderBy: [{ syllabusCode: "asc" }, { optionCode: "asc" }],
    }),
    componentLookupsForSeries(examSeriesId),
  ]);
  return rows.map((row) => mapOption(row, lookups.get(row.syllabusCode.trim().toUpperCase())));
}

export function filterCieOptionsForStudents(rows: CieSyllabusOptionRecord[]) {
  return rows.filter((row) => optionVisibleToStudents(row));
}

export async function listCieOptionsForSyllabus(params: {
  examSeriesId: string;
  syllabusCode: string;
  activeOnly?: boolean;
}) {
  const syllabusCode = params.syllabusCode.trim().toUpperCase();
  const [rows, lookups] = await Promise.all([
    prisma.cieSyllabusOption.findMany({
      where: {
        examSeriesId: params.examSeriesId,
        syllabusCode,
        ...(params.activeOnly === false ? {} : { active: true }),
      },
      orderBy: { optionCode: "asc" },
    }),
    componentLookupsForSeries(params.examSeriesId),
  ]);
  return rows.map((row) => mapOption(row, lookups.get(syllabusCode)));
}

export function toOptionDefs(rows: CieSyllabusOptionRecord[]): CieOptionDef[] {
  return rows.map((row) => ({
    syllabusCode: row.syllabusCode,
    optionCode: row.optionCode,
    componentCodes: row.componentCodes,
  }));
}

/** Option defs for compose matching: only examination components need selected sessions. */
export function toSittingOptionDefs(rows: CieSyllabusOptionRecord[]): CieOptionDef[] {
  return rows.map((row) => ({
    syllabusCode: row.syllabusCode,
    optionCode: row.optionCode,
    componentCodes: sittingComponentCodes(row),
  }));
}

export async function assertCieWindow(registrationWindowId: string) {
  const window = await prisma.registrationWindow.findUnique({
    where: { id: registrationWindowId },
    include: {
      examBoard: { select: { id: true, code: true, name: true } },
      includedSeries: { select: { examSeriesId: true } },
    },
  });
  if (!window) {
    throw new RegistrationError("Registration window not found", 404);
  }
  if (!isCieExamBoard(window.examBoard.code, window.examBoard.name)) {
    throw new RegistrationError("CIE options apply only to Cambridge registration windows", 400);
  }
  return window;
}

export type CieOptionImportRow = {
  syllabusCode: string;
  syllabusTitle?: string | null;
  optionCode: string;
  componentCodes: string[];
  carryForwardComponentCodes?: string[];
  otherComponentCodes?: string[];
  officialDescription?: string | null;
  carryForwardMinRecords?: number | null;
  carryForwardMaxRecords?: number | null;
  disallowedSyllabusCodes?: string[];
  subjectId?: string | null;
  notes?: string | null;
  active?: boolean;
  asLevelOnly?: boolean;
};

function normalizeOptionCodes(codes: string[] | undefined) {
  return (codes ?? []).map(normalizeComponentCode).filter(Boolean);
}

export async function upsertCieOptionsForSeries(params: {
  examBoardId: string;
  examSeriesId: string;
  rows: CieOptionImportRow[];
}) {
  const series = await prisma.examSeries.findUnique({
    where: { id: params.examSeriesId },
    include: { examBoard: { select: { id: true, code: true, name: true } } },
  });
  if (!series) {
    throw new RegistrationError("Exam series not found", 404);
  }
  if (series.examBoardId !== params.examBoardId) {
    throw new RegistrationError("Exam series does not belong to this exam board", 400);
  }
  if (!isCieExamBoard(series.examBoard.code, series.examBoard.name)) {
    throw new RegistrationError("Option catalogue is only for Cambridge (CIE)", 400);
  }

  let upserted = 0;
  for (const row of params.rows) {
    const syllabusCode = row.syllabusCode.trim().toUpperCase();
    const optionCode = row.optionCode.trim().toUpperCase();
    if (!syllabusCode || !optionCode || row.componentCodes.length === 0) continue;

    const componentCodes = row.componentCodes.map(normalizeComponentCode);
    const carryForwardComponentCodes = normalizeOptionCodes(row.carryForwardComponentCodes);
    const otherComponentCodes = normalizeOptionCodes(row.otherComponentCodes);
    const componentSet = new Set(componentCodes);
    for (const code of [...carryForwardComponentCodes, ...otherComponentCodes]) {
      if (!componentSet.has(code)) {
        throw new RegistrationError(
          `Component ${code} is not in option ${syllabusCode}/${optionCode}.`,
          400,
        );
      }
    }
    const limits = carryForwardRecordLimits({
      carryForwardComponentCodes,
      carryForwardMinRecords: row.carryForwardMinRecords,
      carryForwardMaxRecords: row.carryForwardMaxRecords,
    });

    await prisma.cieSyllabusOption.upsert({
      where: {
        examSeriesId_syllabusCode_optionCode: {
          examSeriesId: params.examSeriesId,
          syllabusCode,
          optionCode,
        },
      },
      create: {
        examBoardId: params.examBoardId,
        examSeriesId: params.examSeriesId,
        syllabusCode,
        syllabusTitle: row.syllabusTitle?.trim() || null,
        optionCode,
        componentCodes,
        carryForwardComponentCodes,
        otherComponentCodes,
        officialDescription: row.officialDescription?.trim() || null,
        carryForwardMinRecords: limits.min,
        carryForwardMaxRecords: limits.max,
        disallowedSyllabusCodes: (row.disallowedSyllabusCodes ?? []).map((c) =>
          c.trim().toUpperCase(),
        ),
        subjectId: row.subjectId ?? null,
        notes: row.notes ?? null,
        active: row.active ?? true,
        asLevelOnly: Boolean(row.asLevelOnly),
      },
      update: {
        syllabusTitle: row.syllabusTitle?.trim() || null,
        componentCodes,
        carryForwardComponentCodes,
        otherComponentCodes,
        officialDescription: row.officialDescription?.trim() || null,
        carryForwardMinRecords: limits.min,
        carryForwardMaxRecords: limits.max,
        disallowedSyllabusCodes: (row.disallowedSyllabusCodes ?? []).map((c) =>
          c.trim().toUpperCase(),
        ),
        subjectId: row.subjectId ?? null,
        notes: row.notes ?? null,
        ...(row.active === undefined ? {} : { active: row.active }),
        asLevelOnly: row.asLevelOnly ?? undefined,
      },
    });
    upserted += 1;
  }

  const { reclassifyCieOptionsForSeries } = await import("@/lib/cie/official-catalogue");
  await reclassifyCieOptionsForSeries({ examSeriesId: params.examSeriesId });

  return { upserted };
}

export async function updateCieOptionById(params: {
  optionId: string;
  examSeriesId: string;
  row: CieOptionImportRow;
}) {
  const existing = await prisma.cieSyllabusOption.findUnique({
    where: { id: params.optionId },
  });
  if (!existing) throw new RegistrationError("CIE option not found", 404);
  if (existing.examSeriesId !== params.examSeriesId) {
    throw new RegistrationError("CIE option does not belong to this exam series", 400);
  }

  const syllabusCode = params.row.syllabusCode.trim().toUpperCase();
  const optionCode = params.row.optionCode.trim().toUpperCase();
  if (!syllabusCode || !optionCode || params.row.componentCodes.length === 0) {
    throw new RegistrationError("Syllabus code, option code, and component codes are required.", 400);
  }

  const componentCodes = params.row.componentCodes.map(normalizeComponentCode);
  const carryForwardComponentCodes = normalizeOptionCodes(params.row.carryForwardComponentCodes);
  const otherComponentCodes = normalizeOptionCodes(params.row.otherComponentCodes);
  const componentSet = new Set(componentCodes);
  for (const code of [...carryForwardComponentCodes, ...otherComponentCodes]) {
    if (!componentSet.has(code)) {
      throw new RegistrationError(
        `Component ${code} is not in option ${syllabusCode}/${optionCode}.`,
        400,
      );
    }
  }
  const limits = carryForwardRecordLimits({
    carryForwardComponentCodes,
    carryForwardMinRecords: params.row.carryForwardMinRecords,
    carryForwardMaxRecords: params.row.carryForwardMaxRecords,
  });

  if (syllabusCode !== existing.syllabusCode || optionCode !== existing.optionCode) {
    const clash = await prisma.cieSyllabusOption.findUnique({
      where: {
        examSeriesId_syllabusCode_optionCode: {
          examSeriesId: params.examSeriesId,
          syllabusCode,
          optionCode,
        },
      },
      select: { id: true },
    });
    if (clash && clash.id !== existing.id) {
      throw new RegistrationError(
        `Option ${syllabusCode}/${optionCode} already exists in this series.`,
        400,
      );
    }
  }

  const updated = await prisma.cieSyllabusOption.update({
    where: { id: existing.id },
    data: {
      syllabusCode,
      syllabusTitle: params.row.syllabusTitle?.trim() || null,
      optionCode,
      componentCodes,
      carryForwardComponentCodes,
      otherComponentCodes,
      officialDescription: params.row.officialDescription?.trim() || null,
      carryForwardMinRecords: limits.min,
      carryForwardMaxRecords: limits.max,
      disallowedSyllabusCodes: (params.row.disallowedSyllabusCodes ?? []).map((code) =>
        code.trim().toUpperCase(),
      ),
      notes: params.row.notes ?? null,
      active: params.row.active ?? existing.active,
      asLevelOnly: params.row.asLevelOnly ?? existing.asLevelOnly,
    },
  });

  const { reclassifyCieOptionsForSeries } = await import("@/lib/cie/official-catalogue");
  await reclassifyCieOptionsForSeries({ examSeriesId: params.examSeriesId });
  return updated;
}

export async function setCieOptionActive(params: {
  optionId: string;
  examSeriesId: string;
  active: boolean;
}) {
  const existing = await prisma.cieSyllabusOption.findUnique({
    where: { id: params.optionId },
    select: { id: true, examSeriesId: true, syllabusCode: true, optionCode: true },
  });
  if (!existing) throw new RegistrationError("CIE option not found", 404);
  if (existing.examSeriesId !== params.examSeriesId) {
    throw new RegistrationError("CIE option does not belong to this exam series", 400);
  }
  return prisma.cieSyllabusOption.update({
    where: { id: existing.id },
    data: { active: params.active },
  });
}

export async function setCieSyllabusActive(params: {
  examSeriesId: string;
  syllabusCode: string;
  active: boolean;
}) {
  const syllabusCode = params.syllabusCode.trim().toUpperCase();
  if (!syllabusCode) throw new RegistrationError("Syllabus code is required", 400);
  const result = await prisma.cieSyllabusOption.updateMany({
    where: { examSeriesId: params.examSeriesId, syllabusCode },
    data: { active: params.active },
  });
  if (result.count === 0) {
    throw new RegistrationError(`No CIE options found for syllabus ${syllabusCode}`, 404);
  }
  return { updated: result.count, syllabusCode, active: params.active };
}

export async function setCieComponentActive(params: {
  examSeriesId: string;
  syllabusCode: string;
  componentCode: string;
  active: boolean;
}) {
  const syllabusCode = params.syllabusCode.trim().toUpperCase();
  const componentCode = normalizeComponentCode(params.componentCode);
  if (!syllabusCode) throw new RegistrationError("Syllabus code is required", 400);
  if (!componentCode) throw new RegistrationError("Component code is required", 400);

  const rows = await prisma.cieSyllabusOption.findMany({
    where: { examSeriesId: params.examSeriesId, syllabusCode },
    select: { id: true, componentCodes: true },
  });
  const ids = rows
    .filter((row) =>
      parseJsonStringArray(row.componentCodes)
        .map(normalizeComponentCode)
        .includes(componentCode),
    )
    .map((row) => row.id);
  if (ids.length === 0) {
    throw new RegistrationError(
      `No CIE options found for syllabus ${syllabusCode} component ${componentCode}`,
      404,
    );
  }

  const result = await prisma.cieSyllabusOption.updateMany({
    where: { id: { in: ids } },
    data: { active: params.active },
  });
  return { updated: result.count, syllabusCode, componentCode, active: params.active };
}

/** Resolve Hub subject for a syllabus code within a CIE series (by subject.code). */
export async function resolveSubjectForSyllabus(params: {
  examBoardId: string;
  syllabusCode: string;
  preferredSubjectId?: string | null;
}) {
  if (params.preferredSubjectId) {
    const preferred = await prisma.subject.findUnique({
      where: { id: params.preferredSubjectId },
      include: { qualification: { select: { examBoardId: true } } },
    });
    if (preferred && preferred.qualification.examBoardId === params.examBoardId) {
      return preferred;
    }
  }

  const code = params.syllabusCode.trim().toUpperCase();
  const subjects = await prisma.subject.findMany({
    where: {
      qualification: { examBoardId: params.examBoardId },
    },
    include: { papers: { select: { id: true, code: true } } },
  });
  return subjects.find((s) => s.code.trim().toUpperCase() === code) ?? null;
}

export async function attachCieOptionQualifications(
  examBoardId: string,
  options: CieSyllabusOptionRecord[],
): Promise<CieSyllabusOptionRecord[]> {
  if (options.length === 0) return options;
  const subjects = await prisma.subject.findMany({
    where: { qualification: { examBoardId } },
    select: {
      id: true,
      code: true,
      qualification: { select: { level: true, name: true } },
    },
  });
  const byId = new Map(subjects.map((subject) => [subject.id, subject]));
  const byCode = new Map(
    subjects.map((subject) => [subject.code.trim().toUpperCase(), subject]),
  );

  return options.map((option) => {
    const subject =
      (option.subjectId ? byId.get(option.subjectId) : undefined) ??
      byCode.get(option.syllabusCode.trim().toUpperCase());
    return {
      ...option,
      qualificationLevel: subject?.qualification.level ?? null,
      qualificationName: subject?.qualification.name ?? null,
    };
  });
}
