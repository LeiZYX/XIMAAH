import { normalizeComponentCode } from "@/lib/cie/option-match";
import { RegistrationError } from "@/lib/registrations/errors";

export type OfficialCatalogueComponent = {
  componentCode: string;
  title?: string | null;
  duration?: string | null;
  weighting?: string | null;
};

export type OfficialCatalogueOption = {
  optionCode: string;
  componentCodes: string[];
  asLevelOnly?: boolean;
};

export type OfficialCatalogueSyllabus = {
  syllabusCode: string;
  syllabusTitle?: string | null;
  options: OfficialCatalogueOption[];
  components: OfficialCatalogueComponent[] | Record<string, OfficialCatalogueComponent>;
  disallowedSyllabusCodes?: string[];
};

export type OfficialCataloguePayload = {
  series?: string | null;
  sourceLabel?: string | null;
  sourceVersion?: string | null;
  sourceKind?: string | null;
  syllabuses: OfficialCatalogueSyllabus[];
};

export function componentList(
  components: OfficialCatalogueSyllabus["components"],
): OfficialCatalogueComponent[] {
  if (Array.isArray(components)) {
    return components.map((row) => ({
      ...row,
      componentCode: normalizeComponentCode(row.componentCode),
    }));
  }
  return Object.entries(components ?? {}).map(([code, row]) => ({
    componentCode: normalizeComponentCode(row.componentCode || code),
    title: row.title,
    duration: row.duration,
    weighting: row.weighting,
  }));
}

export function parseOfficialCatalogueJson(raw: unknown): OfficialCataloguePayload {
  if (!raw || typeof raw !== "object") {
    throw new RegistrationError("Official catalogue JSON is invalid.", 400);
  }
  const record = raw as Record<string, unknown>;
  const syllabuses = record.syllabuses;
  if (!Array.isArray(syllabuses) || syllabuses.length === 0) {
    throw new RegistrationError("Official catalogue JSON needs a syllabuses array.", 400);
  }
  return {
    series: typeof record.series === "string" ? record.series : null,
    sourceLabel:
      typeof record.sourceLabel === "string"
        ? record.sourceLabel
        : typeof (record.source as { title?: string } | undefined)?.title === "string"
          ? (record.source as { title: string }).title
          : null,
    sourceVersion:
      typeof record.sourceVersion === "string"
        ? record.sourceVersion
        : typeof record.series === "string"
          ? record.series
          : null,
    sourceKind: typeof record.sourceKind === "string" ? record.sourceKind : "OFFICIAL_SERIES",
    syllabuses: syllabuses as OfficialCatalogueSyllabus[],
  };
}

function splitCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i]!;
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        current += '"';
        i += 1;
      } else {
        quoted = !quoted;
      }
    } else if (char === "," && !quoted) {
      cells.push(current);
      current = "";
    } else {
      current += char;
    }
  }
  cells.push(current);
  return cells;
}

export function parseOfficialCatalogueCsv(text: string): OfficialCataloguePayload {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length < 2) {
    throw new RegistrationError("Official catalogue CSV needs a header and at least one row.", 400);
  }
  const header = splitCsvLine(lines[0]!).map((cell) => cell.trim().toLowerCase());
  const index = (name: string) => header.indexOf(name);
  const required = ["syllabuscode", "optioncode", "componentcode"];
  for (const name of required) {
    if (index(name) < 0) {
      throw new RegistrationError(
        "CSV must include syllabusCode, optionCode, and componentCode columns.",
        400,
      );
    }
  }

  const syllabuses = new Map<string, OfficialCatalogueSyllabus>();
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line);
    const syllabusCode = (cells[index("syllabuscode")] ?? "").trim().toUpperCase();
    const optionCode = (cells[index("optioncode")] ?? "").trim().toUpperCase();
    const componentCode = normalizeComponentCode(cells[index("componentcode")] ?? "");
    if (!syllabusCode || !optionCode || !componentCode) continue;

    let syllabus = syllabuses.get(syllabusCode);
    if (!syllabus) {
      syllabus = {
        syllabusCode,
        syllabusTitle: cells[index("syllabustitle")]?.trim() || null,
        options: [],
        components: [],
      };
      syllabuses.set(syllabusCode, syllabus);
    }

    const components = syllabus.components as OfficialCatalogueComponent[];
    if (!components.some((row) => row.componentCode === componentCode)) {
      components.push({
        componentCode,
        title: cells[index("title")]?.trim() || cells[index("componenttitle")]?.trim() || null,
        duration: cells[index("duration")]?.trim() || null,
        weighting: cells[index("weighting")]?.trim() || null,
      });
    }

    let option = syllabus.options.find((row) => row.optionCode === optionCode);
    if (!option) {
      option = {
        optionCode,
        componentCodes: [],
        asLevelOnly: /^(1|true|yes)$/i.test(cells[index("aslevelonly")] ?? ""),
      };
      syllabus.options.push(option);
    }
    if (!option.componentCodes.includes(componentCode)) {
      option.componentCodes.push(componentCode);
    }
  }

  return {
    sourceKind: "OFFICIAL_SERIES",
    syllabuses: [...syllabuses.values()],
  };
}
