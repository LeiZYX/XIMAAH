import mappingJson from "@/lib/cie/data/november-2026-china-options.json";
import {
  normalizeComponentCode,
  sortComponentCodes,
} from "@/lib/cie/option-match";
import type { CieComponentKind } from "@/lib/cie/component-kind";

export type OfficialComponentRecord = {
  title: string;
  duration: string | null;
  kind: CieComponentKind;
};

export type OfficialOptionRecord = {
  optionCode: string;
  componentCodes: string[];
  asLevelOnly: boolean;
};

export type OfficialSyllabusRecord = {
  syllabusCode: string;
  syllabusTitle: string;
  stagedAssessment: boolean;
  options: OfficialOptionRecord[];
  components: Record<string, OfficialComponentRecord>;
  notes: string[];
};

export type OfficialOptionMapping = {
  series: string;
  administrativeZone: string;
  source: {
    title: string;
    publisher: string;
    notes: string[];
  };
  syllabuses: OfficialSyllabusRecord[];
};

export type OfficialMarkPlan = {
  syllabusCode: string;
  optionCode: string;
  matchedOfficialOption: boolean;
  componentMismatch: boolean;
  carryForwardComponentCodes: string[];
  otherComponentCodes: string[];
  examinationComponentCodes: string[];
  unknownComponentCodes: string[];
  reviewReasons: string[];
};

const mapping = mappingJson as unknown as OfficialOptionMapping;

const syllabusByCode = new Map(
  mapping.syllabuses.map((row) => [row.syllabusCode.trim().toUpperCase(), row]),
);

export const OFFICIAL_MAPPING_SOURCES = [
  "China Guide to Making Entries – November 2026 v3 (China Zone 5), Cambridge University Press & Assessment",
  "Cambridge Guide to Making Entries is published on Cambridge International Direct for each series and zone",
  "Carry-forward regulations supplement for exams officers and centre staff (2026)",
  "Cambridge International AS & A Level Computer Science 9618 syllabus for 2026 and for 2027–2029",
  "https://www.cambridgeinternational.org/exam-administration/cambridge-exams-officers-guide/phase-2-entries/carry-forward-entry-rules",
] as const;

export function getOfficialNovember2026Mapping(): OfficialOptionMapping {
  return mapping;
}

export function findOfficialSyllabus(syllabusCode: string): OfficialSyllabusRecord | null {
  return syllabusByCode.get(syllabusCode.trim().toUpperCase()) ?? null;
}

export function classifyOfficialComponent(
  syllabusCode: string,
  componentCode: string,
): CieComponentKind | null {
  const syllabus = findOfficialSyllabus(syllabusCode);
  if (!syllabus) return null;
  const code = normalizeComponentCode(componentCode);
  const official = syllabus.components[code];
  if (official) return official.kind;

  // 9618 Papers 1–4 are timed examinations, including Paper 4 Practical.
  // Variant digits change by series/zone; carry-forward uses separate mark codes.
  if (syllabus.syllabusCode === "9618" && /^[1-4][0-9]$/.test(code)) {
    return "EXAMINATION";
  }
  return null;
}

function uniqueSorted(codes: string[]): string[] {
  return sortComponentCodes([...new Set(codes.map(normalizeComponentCode).filter(Boolean))]);
}

export function planOfficialOptionMarks(params: {
  syllabusCode: string;
  optionCode: string;
  componentCodes: string[];
}): OfficialMarkPlan {
  const syllabusCode = params.syllabusCode.trim().toUpperCase();
  const optionCode = params.optionCode.trim().toUpperCase();
  const componentCodes = uniqueSorted(params.componentCodes);
  const reviewReasons: string[] = [];
  const syllabus = findOfficialSyllabus(syllabusCode);

  if (!syllabus) {
    return {
      syllabusCode,
      optionCode,
      matchedOfficialOption: false,
      componentMismatch: false,
      carryForwardComponentCodes: [],
      otherComponentCodes: [],
      examinationComponentCodes: [],
      unknownComponentCodes: componentCodes,
      reviewReasons: [
        `Syllabus ${syllabusCode} is not in the November 2026 China Zone 5 official option list.`,
      ],
    };
  }

  const officialOption = syllabus.options.find((row) => row.optionCode === optionCode) ?? null;
  const officialComponents = officialOption
    ? uniqueSorted(officialOption.componentCodes)
    : [];
  const componentMismatch = Boolean(
    officialOption && officialComponents.join(",") !== componentCodes.join(","),
  );

  if (!officialOption) {
    reviewReasons.push(
      `Option ${syllabusCode}/${optionCode} is not in the November 2026 China Zone 5 official list.`,
    );
  } else if (componentMismatch) {
    reviewReasons.push(
      `Option ${syllabusCode}/${optionCode} components ${componentCodes.join(", ")} do not match official ${officialComponents.join(", ")}.`,
    );
  }

  const carryForwardComponentCodes: string[] = [];
  const otherComponentCodes: string[] = [];
  const examinationComponentCodes: string[] = [];
  const unknownComponentCodes: string[] = [];

  for (const code of componentCodes) {
    const kind = classifyOfficialComponent(syllabusCode, code);
    if (kind === "CARRY_FORWARD") carryForwardComponentCodes.push(code);
    else if (kind === "OTHER") otherComponentCodes.push(code);
    else if (kind === "EXAMINATION") examinationComponentCodes.push(code);
    else unknownComponentCodes.push(code);
  }

  if (unknownComponentCodes.length > 0) {
    reviewReasons.push(
      `No official November 2026 component title for ${syllabusCode}: ${unknownComponentCodes.join(", ")}.`,
    );
  }

  if (syllabusCode === "9618" && componentCodes.includes("43")) {
    reviewReasons.push(
      "9618 component 43 is Paper 4 Practical, a timed examination paper, not a carry-forward mark.",
    );
  }

  return {
    syllabusCode,
    optionCode,
    matchedOfficialOption: Boolean(officialOption) && !componentMismatch,
    componentMismatch,
    carryForwardComponentCodes,
    otherComponentCodes,
    examinationComponentCodes,
    unknownComponentCodes,
    reviewReasons,
  };
}

export function seriesLooksLikeNovember(seriesName: string, year: number): boolean {
  const name = seriesName.toLowerCase();
  return year === 2026 && (name.includes("nov") || name.includes("autumn"));
}

export function seriesLooksLikeJune(seriesName: string): boolean {
  const name = seriesName.toLowerCase();
  return name.includes("june") || name.includes("may") || name.includes("summer");
}
