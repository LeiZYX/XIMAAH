import type { CieComponentKind } from "@/lib/cie/component-kind";
import { normalizeComponentCode, sortComponentCodes } from "@/lib/cie/option-match";

export const CIE_ENTRY_RULE_VERSION = "cie-entry-route-v1";

export type CieDerivedComponentKind = CieComponentKind | "UNKNOWN";

export type CieEntryRoute =
  | "AS_ONLY"
  | "LINEAR"
  | "STAGED"
  | "BEST_OF_BOTH"
  | "OTHER"
  | "UNKNOWN";

export type CiePreviousSeries = "June" | "November" | "March";

export type OfficialComponentInput = {
  componentCode: string;
  title?: string | null;
  duration?: string | null;
  weighting?: string | null;
};

export type ClassifiedComponent = {
  componentCode: string;
  title: string | null;
  duration: string | null;
  weighting: string | null;
  kind: CieDerivedComponentKind;
  allowedPreviousSeries: CiePreviousSeries[];
  courseworkLikeCarryForward: boolean;
  missingTitle: boolean;
};

export type OptionClassification = {
  route: CieEntryRoute;
  needsReview: boolean;
  reviewReasons: string[];
  carryForwardComponentCodes: string[];
  otherComponentCodes: string[];
  examinationComponentCodes: string[];
  unknownComponentCodes: string[];
  allowedPreviousSeries: CiePreviousSeries[];
  sittingComponentCodes: string[];
  components: ClassifiedComponent[];
  ruleVersion: string;
};

const SERIES_PATTERN = /\b(June|November|March)\b/gi;
const CARRIED_FORWARD_PATTERN = /carried\s+forward/i;
const COURSEWORK_LIKE_PATTERN =
  /\b(coursework|school\s+based\s+assessment|speaking|practical\s+mark|individual\s+report|team\s+project|performing|composing|oral)\b/i;
const AS_MARK_PATTERN = /\bAS\s+Mark\b/i;

function trimOrNull(value: string | null | undefined): string | null {
  const trimmed = (value ?? "").trim();
  return trimmed ? trimmed : null;
}

export function hasTimedDuration(duration: string | null | undefined): boolean {
  const value = trimOrNull(duration);
  if (!value) return false;
  if (/^[-–—n/a.]+$/i.test(value)) return false;
  return /\d/.test(value);
}

export function parseAllowedPreviousSeries(title: string | null | undefined): CiePreviousSeries[] {
  const text = title ?? "";
  const found = new Set<CiePreviousSeries>();
  for (const match of text.matchAll(SERIES_PATTERN)) {
    const raw = match[1] ?? "";
    const normalized = (raw.charAt(0).toUpperCase() + raw.slice(1).toLowerCase()) as CiePreviousSeries;
    if (normalized === "June" || normalized === "November" || normalized === "March") {
      found.add(normalized);
    }
  }
  return (["June", "November", "March"] as const).filter((series) => found.has(series));
}

export function isCarryForwardTitle(title: string | null | undefined): boolean {
  return CARRIED_FORWARD_PATTERN.test(title ?? "");
}

export function isCourseworkLikeCarryForward(title: string | null | undefined): boolean {
  const text = title ?? "";
  if (!isCarryForwardTitle(text)) return false;
  if (AS_MARK_PATTERN.test(text)) return false;
  return COURSEWORK_LIKE_PATTERN.test(text);
}

/** Classify a component from official title + duration. Does not use component-code prefixes. */
export function classifyOfficialComponentKind(params: {
  title?: string | null;
  duration?: string | null;
}): CieDerivedComponentKind {
  const title = trimOrNull(params.title);
  if (!title) return "UNKNOWN";
  if (isCarryForwardTitle(title)) return "CARRY_FORWARD";
  if (hasTimedDuration(params.duration)) return "EXAMINATION";
  return "OTHER";
}

export function classifyOfficialComponent(input: OfficialComponentInput): ClassifiedComponent {
  const componentCode = normalizeComponentCode(input.componentCode);
  const title = trimOrNull(input.title);
  const duration = trimOrNull(input.duration);
  const weighting = trimOrNull(input.weighting);
  const kind = classifyOfficialComponentKind({ title, duration });
  return {
    componentCode,
    title,
    duration,
    weighting,
    kind,
    allowedPreviousSeries: kind === "CARRY_FORWARD" ? parseAllowedPreviousSeries(title) : [],
    courseworkLikeCarryForward: isCourseworkLikeCarryForward(title),
    missingTitle: !title,
  };
}

function uniqueSeries(components: ClassifiedComponent[]): CiePreviousSeries[] {
  const found = new Set<CiePreviousSeries>();
  for (const component of components) {
    for (const series of component.allowedPreviousSeries) found.add(series);
  }
  return (["June", "November", "March"] as const).filter((series) => found.has(series));
}

function titlesLookAsOnly(components: ClassifiedComponent[]): boolean {
  const sitting = components.filter((row) => row.kind === "EXAMINATION" || row.kind === "OTHER");
  if (sitting.length === 0) return false;
  const titled = sitting.filter((row) => row.title);
  if (titled.length !== sitting.length) return false;
  const hasAs = titled.some((row) => /\bAS Level\b/i.test(row.title ?? ""));
  const hasA2 = titled.some(
    (row) => /\bA Level\b/i.test(row.title ?? "") && !/\bAS Level\b/i.test(row.title ?? ""),
  );
  return hasAs && !hasA2;
}

export function classifyCieOption(params: {
  componentCodes: string[];
  components: OfficialComponentInput[];
  asLevelOnly?: boolean | null;
}): OptionClassification {
  const componentCodes = sortComponentCodes(params.componentCodes);
  const byCode = new Map(
    params.components.map((row) => [normalizeComponentCode(row.componentCode), row]),
  );
  const classified = componentCodes.map((code) =>
    classifyOfficialComponent({
      componentCode: code,
      title: byCode.get(code)?.title,
      duration: byCode.get(code)?.duration,
      weighting: byCode.get(code)?.weighting,
    }),
  );

  const carryForwardComponentCodes = classified
    .filter((row) => row.kind === "CARRY_FORWARD")
    .map((row) => row.componentCode);
  const otherComponentCodes = classified
    .filter((row) => row.kind === "OTHER")
    .map((row) => row.componentCode);
  const examinationComponentCodes = classified
    .filter((row) => row.kind === "EXAMINATION")
    .map((row) => row.componentCode);
  const unknownComponentCodes = classified
    .filter((row) => row.kind === "UNKNOWN")
    .map((row) => row.componentCode);

  const reviewReasons: string[] = [];
  if (unknownComponentCodes.length > 0) {
    reviewReasons.push(
      `Official component title is missing for: ${unknownComponentCodes.join(", ")}.`,
    );
  }
  const courseworkCarry = classified.filter((row) => row.courseworkLikeCarryForward);
  if (courseworkCarry.length > 0) {
    reviewReasons.push(
      "Coursework or other non-AS carry forward needs Exams Office confirmation.",
    );
  }

  const cfComponents = classified.filter((row) => row.kind === "CARRY_FORWARD");
  const allowedPreviousSeries = uniqueSeries(cfComponents);
  const asLevelOnly = Boolean(params.asLevelOnly) || (carryForwardComponentCodes.length === 0 && titlesLookAsOnly(classified));

  let route: CieEntryRoute = "UNKNOWN";
  if (unknownComponentCodes.length === componentCodes.length && componentCodes.length > 0) {
    route = "UNKNOWN";
  } else if (unknownComponentCodes.length > 0) {
    route = "UNKNOWN";
  } else if (asLevelOnly && carryForwardComponentCodes.length === 0) {
    route = "AS_ONLY";
  } else if (carryForwardComponentCodes.length === 0) {
    route = "LINEAR";
  } else if (courseworkCarry.length > 0 && allowedPreviousSeries.length === 0) {
    route = "OTHER";
  } else if (allowedPreviousSeries.length >= 2) {
    route = "BEST_OF_BOTH";
  } else if (carryForwardComponentCodes.length > 0) {
    route = "STAGED";
  }

  if (route === "UNKNOWN") {
    reviewReasons.push("Entry route cannot be classified until official titles are stored.");
  }
  if (route === "OTHER") {
    reviewReasons.push("This option is not a standard linear, staged, or AS Level route.");
  }
  if (
    (route === "STAGED" || route === "BEST_OF_BOTH") &&
    cfComponents.some((row) => row.allowedPreviousSeries.length === 0) &&
    courseworkCarry.length === 0
  ) {
    reviewReasons.push("Carry-forward titles do not name an allowed previous series.");
  }

  const sittingComponentCodes = classified
    .filter((row) => row.kind === "EXAMINATION" || row.kind === "OTHER")
    .map((row) => row.componentCode);

  return {
    route,
    needsReview: reviewReasons.length > 0,
    reviewReasons: [...new Set(reviewReasons)],
    carryForwardComponentCodes,
    otherComponentCodes,
    examinationComponentCodes,
    unknownComponentCodes,
    allowedPreviousSeries,
    sittingComponentCodes,
    components: classified,
    ruleVersion: CIE_ENTRY_RULE_VERSION,
  };
}

export function cieEntryRouteLabel(route: CieEntryRoute | string | null | undefined): string {
  if (route === "AS_ONLY") return "AS Level";
  if (route === "LINEAR") return "Linear";
  if (route === "STAGED") return "Staged";
  if (route === "BEST_OF_BOTH") return "Best of Both";
  if (route === "OTHER") return "Other";
  return "Unclassified";
}

export function optionHasOfficialTitles(option: {
  officialComponentSnapshot?: unknown;
  components?: Array<{ title?: string | null }>;
}): boolean {
  if (Array.isArray(option.components) && option.components.some((row) => Boolean(row.title?.trim()))) {
    return true;
  }
  const snapshot = option.officialComponentSnapshot;
  if (!snapshot || typeof snapshot !== "object") return false;
  return Object.values(snapshot as Record<string, { title?: string | null }>).some((row) =>
    Boolean(row?.title?.trim()),
  );
}

/** Hide incomplete or unconfirmed options from students. EO_CONFIRMED remains visible. */
export function optionVisibleToStudents(option: {
  active?: boolean;
  reviewStatus?: string | null;
  officialComponentSnapshot?: unknown;
  components?: Array<{ title?: string | null }>;
}): boolean {
  if (option.active === false) return false;
  if (option.reviewStatus === "EO_CONFIRMED") return true;
  if (!optionHasOfficialTitles(option)) return false;
  if (option.reviewStatus === "AUTO") return true;
  if (option.reviewStatus === "NEEDS_REVIEW") return false;
  return true;
}
