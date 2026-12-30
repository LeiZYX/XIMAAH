import { examSessionCalendarDateKey } from "@/lib/calendar/session-datetime";
import { cieEntryRouteLabel } from "@/lib/cie/entry-classification";
import { resolveLevelCategory } from "@/lib/level-categories";

export function formatCieStudentSessionWhen(
  dateIso: string | null | undefined,
  startTime?: string | null,
): string | null {
  if (!dateIso) return null;
  const date = new Date(dateIso);
  const dateKey = Number.isNaN(date.getTime())
    ? dateIso.slice(0, 10)
    : examSessionCalendarDateKey(date);
  if (!dateKey) return null;
  const time = startTime?.trim();
  return time ? `${dateKey} · ${time}` : dateKey;
}

export function isCieALevelEntryPath(params: {
  qualificationLevel?: string | null;
  asLevelOnly?: boolean | null;
}): boolean {
  if (params.asLevelOnly) return true;
  const level = params.qualificationLevel?.trim() ?? "";
  if (!level) return false;
  const category = resolveLevelCategory(level);
  return category === "A_LEVEL" || category === "AS_LEVEL";
}

export function studentCieQualificationTypeLabel(
  qualificationLevel?: string | null,
  qualificationName?: string | null,
): string | null {
  const level = qualificationLevel?.trim();
  if (level) return level;
  const name = qualificationName?.trim();
  return name || null;
}

export function studentCieEntryRouteLabel(params: {
  qualificationLevel?: string | null;
  asLevelOnly?: boolean | null;
  derivedRoute?: string | null;
  reviewStatus?: string | null;
}): string | null {
  if (!isCieALevelEntryPath(params)) return null;
  const route = (params.derivedRoute ?? "UNKNOWN").trim().toUpperCase();
  if (route === "UNKNOWN") return null;
  if (
    route === "LINEAR" ||
    route === "STAGED" ||
    route === "BEST_OF_BOTH" ||
    route === "AS_ONLY" ||
    route === "OTHER"
  ) {
    return cieEntryRouteLabel(route);
  }
  return null;
}

export function cieOptionNeedsStudentReview(params: {
  derivedRoute?: string | null;
  reviewStatus?: string | null;
  components?: Array<{ kind?: string | null }>;
}): boolean {
  const route = (params.derivedRoute ?? "UNKNOWN").trim().toUpperCase();
  if (route === "UNKNOWN") return true;
  if ((params.reviewStatus ?? "").trim().toUpperCase() === "NEEDS_REVIEW") return true;
  return (params.components ?? []).some((component) => component.kind === "UNKNOWN");
}

export function studentCiePreviousResultsLine(params: {
  derivedRoute?: string | null;
  reviewStatus?: string | null;
  carryForwardComponentCodes?: string[] | null;
  components?: Array<{ kind?: string | null }>;
}): string {
  const carryCount = (params.carryForwardComponentCodes ?? []).filter(Boolean).length;
  if (carryCount > 0) {
    return "Previous results are needed for the carry-forward components.";
  }
  if (cieOptionNeedsStudentReview(params)) {
    return "The Exams Office is confirming whether previous results are needed.";
  }
  return "Previous results are not needed.";
}

export function studentCieGuideLines(params: {
  qualificationLevel?: string | null;
  asLevelOnly?: boolean | null;
  derivedRoute?: string | null;
  reviewStatus?: string | null;
  carryForwardComponentCodes?: string[] | null;
  components?: Array<{
    code: string;
    title?: string | null;
    kind?: string | null;
  }>;
  allowedPreviousSeries?: string[] | null;
}): string[] {
  const components = params.components ?? [];
  const sitting = components.filter(
    (row) => row.kind === "EXAMINATION" || row.kind === "OTHER" || !row.kind,
  );
  const carry = components.filter((row) => row.kind === "CARRY_FORWARD");
  const satThisSeries = sitting.map((row) =>
    row.title ? `${row.code} — ${row.title}` : row.code,
  );
  const carryForwardTitles = carry.map((row) =>
    row.title ? `${row.code} — ${row.title}` : row.code,
  );

  const lines: string[] = [];
  if (satThisSeries.length > 0) {
    lines.push(`Sat this series: ${satThisSeries.join("; ")}.`);
  } else {
    lines.push("No examination or other assessment components are listed for this series.");
  }
  lines.push(studentCiePreviousResultsLine(params));
  if (carryForwardTitles.length > 0) {
    lines.push(`Carry forward: ${carryForwardTitles.join("; ")}.`);
  }
  const allowed = params.allowedPreviousSeries ?? [];
  if (allowed.length > 0) {
    lines.push(`Allowed previous series: ${allowed.join(" or ")}.`);
  }
  const routeLabel = studentCieEntryRouteLabel(params);
  if (routeLabel === "Best of Both") {
    lines.push(
      "Best of Both needs at least one valid previous AS result. Every previous series is not required.",
    );
  }
  if (routeLabel === "Staged" && allowed.length > 0) {
    lines.push(`This staged option carries forward a previous ${allowed.join(" or ")} result.`);
  }
  return lines;
}
