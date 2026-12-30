import { parseAllowedPreviousSeries } from "@/lib/cie/entry-classification";
import {
  formatCiePreviousSeriesLabel,
  type CieGuideSeriesContext,
} from "@/lib/cie/previous-series-label";
import { isCieALevelEntryPath } from "@/lib/cie/student-display";

export type { CieGuideSeriesContext };

export type CieGuideComponent = {
  code: string;
  title: string | null;
  kind: "EXAMINATION" | "CARRY_FORWARD" | "OTHER" | "UNKNOWN";
};

export type CieGuideOption = {
  optionCode: string;
  syllabusCode: string;
  syllabusTitle?: string | null;
  componentCodes: string[];
  carryForwardComponentCodes?: string[];
  otherComponentCodes?: string[];
  asLevelOnly?: boolean;
  derivedRoute?: string | null;
  allowedPreviousSeries?: string[] | null;
  qualificationLevel?: string | null;
  qualificationName?: string | null;
  carryForwardMinRecords?: number | null;
  reviewStatus?: string | null;
  components?: CieGuideComponent[];
};

export type CieGuideAnswers = {
  qualificationGoal?: "AS" | "A_LEVEL";
  previousAsUse?: "NONE" | "A2_ONLY" | "RESIT_BEST";
  previousSeries?: string;
  previousSeriesList?: string[];
  tier?: "CORE" | "EXTENDED";
  practical?: "PRACTICAL_TEST" | "ALTERNATIVE";
  practicalVariant?: string;
  coursework?: "THIS_SERIES" | "CARRY_FORWARD";
  fallbackOptionCode?: string;
};

export type CieGuideQuestionId = Exclude<
  keyof CieGuideAnswers,
  "fallbackOptionCode" | "practicalVariant"
>;

export type CieGuideQuestion = {
  id: CieGuideQuestionId;
  prompt: string;
  multiple?: boolean;
  choices: Array<{ value: string; label: string }>;
};

const SERIES_ORDER = ["June", "November", "March"] as const;

function sittingComponents(option: CieGuideOption): CieGuideComponent[] {
  const carry = new Set((option.carryForwardComponentCodes ?? []).map((code) => code.trim()));
  const other = new Set((option.otherComponentCodes ?? []).map((code) => code.trim()));
  const listed = option.components ?? [];
  if (listed.length > 0) {
    return listed.filter(
      (component) =>
        component.kind === "EXAMINATION" ||
        component.kind === "OTHER" ||
        component.kind === "UNKNOWN",
    );
  }
  return option.componentCodes
    .filter((code) => !carry.has(code) && !other.has(code))
    .map((code) => ({ code, title: null, kind: "EXAMINATION" as const }));
}

function sittingTitles(option: CieGuideOption): string[] {
  return sittingComponents(option)
    .map((component) => component.title?.trim() ?? "")
    .filter(Boolean);
}

function sittingCodes(option: CieGuideOption): string[] {
  return sittingComponents(option).map((component) => component.code);
}

function hasCarryForward(option: CieGuideOption): boolean {
  if ((option.carryForwardComponentCodes ?? []).length > 0) return true;
  return (option.components ?? []).some((component) => component.kind === "CARRY_FORWARD");
}

function isAsOnly(option: CieGuideOption): boolean {
  if (option.asLevelOnly) return true;
  return (option.derivedRoute ?? "").toUpperCase() === "AS_ONLY";
}

function routeOf(option: CieGuideOption): string {
  return (option.derivedRoute ?? "UNKNOWN").trim().toUpperCase();
}

function knownRoute(route: string): boolean {
  return route === "AS_ONLY" || route === "LINEAR" || route === "STAGED" || route === "BEST_OF_BOTH";
}

function sittingKey(option: CieGuideOption): string {
  return [...sittingCodes(option)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).join(",");
}

function isProperSubset(inner: string[], outer: string[]): boolean {
  if (inner.length === 0 || inner.length >= outer.length) return false;
  const outerSet = new Set(outer);
  return inner.every((code) => outerSet.has(code));
}

function carryForwardSeries(option: CieGuideOption): string[] {
  const fromField = (option.allowedPreviousSeries ?? []).map((series) => series.trim()).filter(Boolean);
  if (fromField.length > 0) return fromField;
  const found = new Set<string>();
  for (const component of option.components ?? []) {
    if (component.kind !== "CARRY_FORWARD" && !(option.carryForwardComponentCodes ?? []).includes(component.code)) {
      continue;
    }
    for (const series of parseAllowedPreviousSeries(component.title)) found.add(series);
  }
  return SERIES_ORDER.filter((series) => found.has(series));
}

function carryForwardLabel(option: CieGuideOption): string {
  const titles = (option.components ?? [])
    .filter(
      (component) =>
        component.kind === "CARRY_FORWARD" ||
        (option.carryForwardComponentCodes ?? []).includes(component.code),
    )
    .map((component) => component.title?.trim() || component.code)
    .filter(Boolean);
  return titles.join("; ");
}

/** Fill missing AS-only / route / previous-series data from option structure and titles. */
export function enrichCieGuideOptions(options: CieGuideOption[]): CieGuideOption[] {
  const noCarry = options.filter((option) => !hasCarryForward(option));
  const linearLike = noCarry.filter((option) => {
    const sitting = sittingCodes(option);
    return !noCarry.some(
      (other) => other !== option && isProperSubset(sitting, sittingCodes(other)),
    );
  });
  const asOnlyLike = noCarry.filter((option) => {
    if (option.asLevelOnly || routeOf(option) === "AS_ONLY") return true;
    const sitting = sittingCodes(option);
    return linearLike.some((linear) => isProperSubset(sitting, sittingCodes(linear)));
  });

  return options.map((option) => {
    const storedRoute = routeOf(option);
    const series = carryForwardSeries(option);
    let derivedRoute = storedRoute;
    let asLevelOnly = Boolean(option.asLevelOnly) || storedRoute === "AS_ONLY";
    const titled = sittingTitles(option).length > 0 || (option.components ?? []).some((row) => row.title?.trim());

    if (!titled) {
      return {
        ...option,
        asLevelOnly,
        derivedRoute: knownRoute(storedRoute) ? storedRoute : "UNKNOWN",
        allowedPreviousSeries: series.length > 0 ? series : option.allowedPreviousSeries,
      };
    }

    if (!knownRoute(storedRoute)) {
      if (asOnlyLike.includes(option) && !hasCarryForward(option)) {
        derivedRoute = "AS_ONLY";
        asLevelOnly = true;
      } else if (!hasCarryForward(option)) {
        derivedRoute = "LINEAR";
      } else if (series.length >= 2) {
        derivedRoute = "BEST_OF_BOTH";
      } else if (
        linearLike.some((linear) => sittingKey(option) === sittingKey(linear)) ||
        asOnlyLike.some((asOption) =>
          sittingCodes(asOption).every((code) => sittingCodes(option).includes(code)),
        )
      ) {
        derivedRoute = "BEST_OF_BOTH";
      } else {
        derivedRoute = "STAGED";
      }
    } else if (storedRoute === "AS_ONLY") {
      asLevelOnly = true;
    }

    return {
      ...option,
      asLevelOnly,
      derivedRoute,
      allowedPreviousSeries: series.length > 0 ? series : option.allowedPreviousSeries,
    };
  });
}

function titlesHave(option: CieGuideOption, pattern: RegExp): boolean {
  return sittingTitles(option).some((title) => pattern.test(title));
}

function syllabusIsALevel(options: CieGuideOption[]): boolean {
  return options.some((option) => {
    if (
      isCieALevelEntryPath({
        qualificationLevel: option.qualificationLevel,
        asLevelOnly: option.asLevelOnly,
      }) ||
      isAsOnly(option) ||
      (option.components ?? []).some((component) => /\bAS Mark\b/i.test(component.title ?? ""))
    ) {
      return true;
    }
    const name = `${option.qualificationLevel ?? ""} ${option.qualificationName ?? ""}`;
    if (/\bA[\s-]?Level\b|\bAS Level\b/i.test(name)) return true;
    const route = routeOf(option);
    return route === "AS_ONLY" || route === "STAGED" || route === "BEST_OF_BOTH";
  });
}

function uniqueValues(values: string[]): string[] {
  return [...new Set(values.filter(Boolean))];
}

function previousSeriesChoices(
  options: CieGuideOption[],
  context?: CieGuideSeriesContext | null,
): Array<{ value: string; label: string }> {
  const found = new Set<string>();
  for (const option of options) {
    for (const series of carryForwardSeries(option)) found.add(series);
  }
  if (found.size >= 1) {
    const ordered: string[] = SERIES_ORDER.filter((series) => found.has(series));
    for (const series of found) {
      if (!ordered.includes(series)) ordered.push(series);
    }
    return ordered.map((value) => ({
      value,
      label: formatCiePreviousSeriesLabel(value, context),
    }));
  }

  const labels = uniqueValues(options.map(carryForwardLabel));
  if (labels.length >= 1) {
    return labels.map((value) => ({ value, label: value }));
  }
  return [];
}

export function cieGuideOptionNeedsReview(option: CieGuideOption): boolean {
  const components = option.components ?? [];
  if (components.length === 0) return true;
  if (components.some((component) => !component.title?.trim() || component.kind === "UNKNOWN")) {
    return true;
  }
  if ((option.reviewStatus ?? "").toUpperCase() === "NEEDS_REVIEW") return true;
  if (syllabusIsALevel([option]) && !isAsOnly(option) && !knownRoute(routeOf(option))) {
    return true;
  }
  return false;
}

export function cieGuideStudentOptions(options: CieGuideOption[]): CieGuideOption[] {
  return enrichCieGuideOptions(options).filter((option) => !cieGuideOptionNeedsReview(option));
}

function remainingALevelRoutes(options: CieGuideOption[]): Set<string> {
  return new Set(
    options.filter((option) => !isAsOnly(option)).map(routeOf).filter((route) => knownRoute(route)),
  );
}

export function applyCieGuideDerivedAnswers(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
): CieGuideAnswers {
  const next = { ...answers };
  const prepared = cieGuideStudentOptions(options);
  let remaining = filterPreparedCieGuideOptions(prepared, next);

  if (syllabusIsALevel(prepared) && next.qualificationGoal !== "AS" && !next.previousAsUse) {
    const routes = remainingALevelRoutes(remaining);
    if (routes.size === 1) {
      if (routes.has("LINEAR")) next.previousAsUse = "NONE";
      if (routes.has("STAGED")) next.previousAsUse = "A2_ONLY";
      if (routes.has("BEST_OF_BOTH")) next.previousAsUse = "RESIT_BEST";
      remaining = filterPreparedCieGuideOptions(prepared, next);
    }
  }

  if (next.previousAsUse === "A2_ONLY" && !next.previousSeries) {
    const series = previousSeriesChoices(remaining.filter((option) => routeOf(option) === "STAGED"));
    if (series.length === 1) next.previousSeries = series[0]?.value;
  }

  return next;
}

export function pruneCieGuideAnswers(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
  context?: CieGuideSeriesContext | null,
): CieGuideAnswers {
  const next: CieGuideAnswers = { ...answers, fallbackOptionCode: undefined };
  const asked = new Set<CieGuideQuestionId>();
  const walk: CieGuideAnswers = {};
  for (let step = 0; step < 12; step += 1) {
    const derived = applyCieGuideDerivedAnswers(options, walk);
    const question = nextCieGuideQuestion(options, derived, context);
    if (!question) break;
    asked.add(question.id);
    const value = next[question.id];
    if (value == null || (Array.isArray(value) && value.length === 0)) break;
    (walk as Record<string, unknown>)[question.id] = value;
  }
  (Object.keys(next) as Array<keyof CieGuideAnswers>).forEach((key) => {
    if (key === "fallbackOptionCode" || key === "practicalVariant") {
      delete next[key];
      return;
    }
    if (!asked.has(key) && next[key] != null) {
      const derived = applyCieGuideDerivedAnswers(options, walk);
      if (key === "previousSeries" && derived.previousSeries && !answers.previousSeries) return;
      if (!asked.has(key)) delete next[key];
    }
  });
  return applyCieGuideDerivedAnswers(options, next);
}

function filterPreparedCieGuideOptions(
  prepared: CieGuideOption[],
  answers: CieGuideAnswers,
): CieGuideOption[] {
  const resolved = answers;
  return prepared.filter((option) => {
    if (resolved.qualificationGoal === "AS" && !isAsOnly(option)) return false;
    if (resolved.qualificationGoal === "A_LEVEL" && isAsOnly(option)) return false;
    if (resolved.previousAsUse === "NONE") {
      if (isAsOnly(option) || hasCarryForward(option) || routeOf(option) === "BEST_OF_BOTH") {
        return false;
      }
      if (routeOf(option) === "STAGED") return false;
    }
    if (resolved.previousAsUse === "A2_ONLY" && routeOf(option) !== "STAGED") return false;
    if (resolved.previousAsUse === "RESIT_BEST" && routeOf(option) !== "BEST_OF_BOTH") return false;
    if (resolved.previousSeries && routeOf(option) === "STAGED") {
      const allowed = carryForwardSeries(option);
      if (allowed.length > 0 && !allowed.includes(resolved.previousSeries)) return false;
      if (allowed.length === 0) {
        const label = carryForwardLabel(option);
        if (label && label !== resolved.previousSeries) return false;
      }
    }
    if (resolved.tier === "CORE" && !titlesHave(option, /\bCore\b/i)) return false;
    if (resolved.tier === "EXTENDED" && !titlesHave(option, /\bExtended\b/i)) return false;
    if (resolved.practical === "PRACTICAL_TEST" && !titlesHave(option, /Practical Test/i)) {
      return false;
    }
    if (resolved.practical === "ALTERNATIVE" && !titlesHave(option, /Alternative to Practical/i)) {
      return false;
    }
    if (resolved.coursework === "THIS_SERIES") {
      const hasOther = (option.otherComponentCodes ?? []).length > 0
        || (option.components ?? []).some((component) => component.kind === "OTHER");
      if (!hasOther || hasCarryForward(option)) return false;
    }
    if (resolved.coursework === "CARRY_FORWARD" && !hasCarryForward(option)) return false;
    return true;
  });
}

export function filterCieGuideOptions(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
): CieGuideOption[] {
  const resolved = applyCieGuideDerivedAnswers(options, answers);
  return filterPreparedCieGuideOptions(cieGuideStudentOptions(options), resolved);
}

function nextResolutionQuestion(
  prepared: CieGuideOption[],
  remaining: CieGuideOption[],
  answers: CieGuideAnswers,
  context?: CieGuideSeriesContext | null,
): CieGuideQuestion | null {
  if (remaining.length <= 1) return null;

  if (syllabusIsALevel(prepared) && !answers.qualificationGoal) {
    const hasAs = remaining.some(isAsOnly);
    const hasALevel = remaining.some((option) => !isAsOnly(option));
    if (hasAs && hasALevel) {
      return {
        id: "qualificationGoal",
        prompt: "Which qualification are you entering for?",
        choices: [
          { value: "AS", label: "AS Level only" },
          { value: "A_LEVEL", label: "Full A Level qualification" },
        ],
      };
    }
  }

  if (syllabusIsALevel(prepared) && answers.qualificationGoal !== "AS" && !answers.previousAsUse) {
    const routes = remainingALevelRoutes(remaining);
    const choices: Array<{ value: string; label: string }> = [];
    if (routes.has("LINEAR") || remaining.some((option) => !hasCarryForward(option) && !isAsOnly(option))) {
      choices.push({ value: "NONE", label: "Take all AS and A2 papers this series." });
    }
    if (routes.has("STAGED")) {
      choices.push({
        value: "A2_ONLY",
        label: "Take A2 papers only and carry forward my previous AS results.",
      });
    }
    if (routes.has("BEST_OF_BOTH")) {
      choices.push({
        value: "RESIT_BEST",
        label: "Retake AS papers alongside A2 and use the best eligible AS results.",
      });
    }
    if (choices.length >= 2) {
      return {
        id: "previousAsUse",
        prompt: "How would you like to complete your A Level?",
        choices,
      };
    }
  }

  if (answers.previousAsUse === "A2_ONLY" && !answers.previousSeries) {
    const series = previousSeriesChoices(
      remaining.filter((option) => routeOf(option) === "STAGED"),
      context,
    );
    if (series.length >= 2) {
      return {
        id: "previousSeries",
        prompt: "Which series are your previous AS results from?",
        choices: series,
      };
    }
  }

  if (!answers.tier) {
    const hasCore = remaining.some((option) => titlesHave(option, /\bCore\b/i));
    const hasExtended = remaining.some((option) => titlesHave(option, /\bExtended\b/i));
    if (hasCore && hasExtended) {
      return {
        id: "tier",
        prompt: "Which assessment tier are you taking?",
        choices: [
          { value: "CORE", label: "Core" },
          { value: "EXTENDED", label: "Extended" },
        ],
      };
    }
  }

  if (!answers.practical) {
    const hasPractical = remaining.some((option) => titlesHave(option, /Practical Test/i));
    const hasAlternative = remaining.some((option) => titlesHave(option, /Alternative to Practical/i));
    if (hasPractical && hasAlternative) {
      return {
        id: "practical",
        prompt: "How will you take the practical assessment?",
        choices: [
          { value: "PRACTICAL_TEST", label: "Practical Test" },
          { value: "ALTERNATIVE", label: "Alternative to Practical" },
        ],
      };
    }
  }

  if (!answers.coursework) {
    const thisSeries = remaining.some((option) => {
      const hasOther =
        (option.otherComponentCodes ?? []).length > 0 ||
        (option.components ?? []).some((component) => component.kind === "OTHER");
      return hasOther && !hasCarryForward(option);
    });
    const carry = remaining.some(
      (option) =>
        hasCarryForward(option) &&
        ((option.otherComponentCodes ?? []).length > 0 ||
          (option.components ?? []).some((component) => component.kind === "OTHER") ||
          (option.components ?? []).some((component) =>
            /coursework/i.test(component.title ?? ""),
          )),
    );
    if (thisSeries && carry) {
      return {
        id: "coursework",
        prompt: "Are you submitting new coursework or carrying forward a previous coursework mark?",
        choices: [
          { value: "THIS_SERIES", label: "Submit new coursework" },
          { value: "CARRY_FORWARD", label: "Carry forward previous coursework marks" },
        ],
      };
    }
  }

  return null;
}

function nextEligibilityQuestion(
  remaining: CieGuideOption[],
  answers: CieGuideAnswers,
  context?: CieGuideSeriesContext | null,
): CieGuideQuestion | null {
  if (remaining.length !== 1) return null;
  const option = remaining[0];
  if (!option) return null;
  if (routeOf(option) === "BEST_OF_BOTH" && !(answers.previousSeriesList ?? []).length) {
    const series = previousSeriesChoices([option], context);
    if (series.length > 0) {
      return {
        id: "previousSeriesList",
        prompt: "Which eligible previous AS results do you have?",
        multiple: true,
        choices: series,
      };
    }
  }
  return null;
}

export function nextCieGuideQuestion(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
  context?: CieGuideSeriesContext | null,
): CieGuideQuestion | null {
  const prepared = cieGuideStudentOptions(options);
  const resolved = applyCieGuideDerivedAnswers(options, answers);
  const remaining = filterPreparedCieGuideOptions(prepared, resolved);
  return (
    nextResolutionQuestion(prepared, remaining, resolved, context) ??
    nextEligibilityQuestion(remaining, resolved, context)
  );
}

export function cieGuideBestOfBothSelectionValid(
  option: CieGuideOption,
  selectedSeries: string[] | undefined,
): boolean {
  const allowed = new Set(carryForwardSeries(option));
  const selected = [...new Set((selectedSeries ?? []).map((value) => value.trim()).filter(Boolean))];
  if (selected.length === 0) return false;
  if (selected.some((value) => allowed.size > 0 && !allowed.has(value))) return false;
  const minimum = Math.max(1, option.carryForwardMinRecords ?? 1);
  return selected.length >= Math.min(minimum, Math.max(allowed.size, 1));
}

export function resolveCieGuideOption(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
): CieGuideOption | null {
  const remaining = filterCieGuideOptions(options, answers);
  return remaining.length === 1 ? remaining[0] ?? null : null;
}

export function cieGuideNeedsEoConfirmation(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
  context?: CieGuideSeriesContext | null,
): boolean {
  const remaining = filterCieGuideOptions(options, answers);
  return remaining.length > 1 && nextCieGuideQuestion(options, answers, context) === null;
}

export function cieGuideNeedsFallbackChoice(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
): boolean {
  return cieGuideNeedsEoConfirmation(options, answers);
}

export function cieGuideHasNoMatch(options: CieGuideOption[], answers: CieGuideAnswers): boolean {
  return filterCieGuideOptions(options, answers).length === 0;
}

export function cieGuideQuestionNumber(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
  context?: CieGuideSeriesContext | null,
): number {
  const asked = [
    answers.qualificationGoal,
    answers.previousAsUse,
    answers.previousSeries,
    answers.previousSeriesList?.length ? "yes" : "",
    answers.tier,
    answers.practical,
    answers.coursework,
  ].filter(Boolean).length;
  return nextCieGuideQuestion(options, answers, context) ? asked + 1 : asked;
}

export function cieGuidePathLabel(option: CieGuideOption, answers: CieGuideAnswers): string {
  const parts: string[] = [];
  const level = option.qualificationLevel?.trim() || option.qualificationName?.trim();
  if (isAsOnly(option) || answers.qualificationGoal === "AS") {
    parts.push("AS Level only");
  } else if (level) {
    parts.push(level);
  }
  if (answers.tier === "CORE") parts.push("Core");
  if (answers.tier === "EXTENDED") parts.push("Extended");
  if (answers.previousAsUse === "NONE") parts.push("Take all AS and A2 papers this series");
  if (answers.previousAsUse === "A2_ONLY" && answers.previousSeries) {
    parts.push(`Using ${answers.previousSeries} AS results`);
  } else if (answers.previousAsUse === "A2_ONLY") {
    parts.push("Take A2 papers only");
  }
  if (answers.previousAsUse === "RESIT_BEST") {
    parts.push("Retake AS papers alongside A2");
  }
  if (answers.practical === "PRACTICAL_TEST") parts.push("Practical Test");
  if (answers.practical === "ALTERNATIVE") parts.push("Alternative to Practical");
  return uniqueValues(parts).join(" · ");
}

export function cieGuideComponentLine(component: CieGuideComponent): string {
  return component.title ? `${component.code}  ${component.title}` : component.code;
}
