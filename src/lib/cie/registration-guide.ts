import { parseAllowedPreviousSeries } from "@/lib/cie/entry-classification";
import { isCieALevelEntryPath } from "@/lib/cie/student-display";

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
  components?: CieGuideComponent[];
};

export type CieGuideAnswers = {
  qualificationGoal?: "AS" | "A_LEVEL";
  previousAsUse?: "NONE" | "A2_ONLY" | "RESIT_BEST";
  previousSeries?: string;
  tier?: "CORE" | "EXTENDED";
  practical?: "PRACTICAL_TEST" | "ALTERNATIVE";
  practicalVariant?: string;
  coursework?: "THIS_SERIES" | "CARRY_FORWARD";
  fallbackOptionCode?: string;
};

export type CieGuideQuestionId = Exclude<keyof CieGuideAnswers, "fallbackOptionCode">;

export type CieGuideQuestion = {
  id: CieGuideQuestionId;
  prompt: string;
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

function previousSeriesChoices(options: CieGuideOption[]): Array<{ value: string; label: string }> {
  const found = new Set<string>();
  for (const option of options) {
    for (const series of carryForwardSeries(option)) found.add(series);
  }
  if (found.size >= 2) {
    const ordered: string[] = SERIES_ORDER.filter((series) => found.has(series));
    for (const series of found) {
      if (!ordered.includes(series)) ordered.push(series);
    }
    return ordered.map((value) => ({ value, label: value }));
  }

  const labels = uniqueValues(options.map(carryForwardLabel));
  if (labels.length >= 2) {
    return labels.map((value) => ({ value, label: value }));
  }
  return [];
}

function practicalVariantChoices(options: CieGuideOption[]): Array<{ value: string; label: string }> {
  const byCode = new Map<string, string>();
  for (const option of options) {
    for (const component of sittingComponents(option)) {
      const title = component.title?.trim() ?? "";
      if (!title) continue;
      if (!/practical/i.test(title)) continue;
      if (/alternative to practical/i.test(title)) continue;
      if (/practical test/i.test(title)) continue;
      byCode.set(component.code, title);
    }
  }
  const codesInSome = [...byCode.keys()].filter((code) =>
    options.some((option) => sittingCodes(option).includes(code)),
  );
  const distinguishing = codesInSome.filter((code) => {
    const withCode = options.filter((option) => sittingCodes(option).includes(code)).length;
    return withCode > 0 && withCode < options.length;
  });
  if (distinguishing.length < 2) return [];
  return distinguishing
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((code) => ({
      value: code,
      label: byCode.get(code) ?? code,
    }));
}

export function filterCieGuideOptions(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
): CieGuideOption[] {
  return enrichCieGuideOptions(options).filter((option) => {
    if (answers.fallbackOptionCode && option.optionCode !== answers.fallbackOptionCode) {
      return false;
    }
    if (answers.qualificationGoal === "AS" && !isAsOnly(option)) return false;
    if (answers.qualificationGoal === "A_LEVEL" && isAsOnly(option)) return false;
    if (answers.previousAsUse === "NONE") {
      if (isAsOnly(option) || hasCarryForward(option) || routeOf(option) === "BEST_OF_BOTH") {
        return false;
      }
      if (routeOf(option) === "STAGED") return false;
    }
    if (answers.previousAsUse === "A2_ONLY" && routeOf(option) !== "STAGED") return false;
    if (answers.previousAsUse === "RESIT_BEST" && routeOf(option) !== "BEST_OF_BOTH") return false;
    if (answers.previousSeries && routeOf(option) === "STAGED") {
      const allowed = carryForwardSeries(option);
      if (allowed.length > 0 && !allowed.includes(answers.previousSeries)) return false;
      if (allowed.length === 0) {
        const label = carryForwardLabel(option);
        if (label && label !== answers.previousSeries) return false;
      }
    }
    if (answers.tier === "CORE" && !titlesHave(option, /\bCore\b/i)) return false;
    if (answers.tier === "EXTENDED" && !titlesHave(option, /\bExtended\b/i)) return false;
    if (answers.practical === "PRACTICAL_TEST" && !titlesHave(option, /Practical Test/i)) {
      return false;
    }
    if (answers.practical === "ALTERNATIVE" && !titlesHave(option, /Alternative to Practical/i)) {
      return false;
    }
    if (answers.practicalVariant && !sittingCodes(option).includes(answers.practicalVariant)) {
      return false;
    }
    if (answers.coursework === "THIS_SERIES") {
      const hasOther = (option.otherComponentCodes ?? []).length > 0
        || (option.components ?? []).some((component) => component.kind === "OTHER");
      if (!hasOther || hasCarryForward(option)) return false;
    }
    if (answers.coursework === "CARRY_FORWARD" && !hasCarryForward(option)) return false;
    return true;
  });
}

export function nextCieGuideQuestion(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
): CieGuideQuestion | null {
  const prepared = enrichCieGuideOptions(options);
  const remaining = filterCieGuideOptions(prepared, answers);
  if (remaining.length <= 1) return null;

  if (syllabusIsALevel(prepared) && !answers.qualificationGoal) {
    const hasAs = remaining.some(isAsOnly);
    const hasALevel = remaining.some((option) => !isAsOnly(option));
    if (hasAs && hasALevel) {
      return {
        id: "qualificationGoal",
        prompt: "What are you taking this series?",
        choices: [
          { value: "AS", label: "AS Level only" },
          { value: "A_LEVEL", label: "Full A Level" },
        ],
      };
    }
  }

  if (syllabusIsALevel(prepared) && answers.qualificationGoal !== "AS" && !answers.previousAsUse) {
    const routes = new Set(remaining.map(routeOf));
    const choices: Array<{ value: string; label: string }> = [];
    if (routes.has("LINEAR") || remaining.some((option) => !hasCarryForward(option) && !isAsOnly(option))) {
      choices.push({ value: "NONE", label: "No — sit every paper this series" });
    }
    if (routes.has("STAGED")) {
      choices.push({ value: "A2_ONLY", label: "Yes — sit A2 only this series" });
    }
    if (routes.has("BEST_OF_BOTH")) {
      choices.push({
        value: "RESIT_BEST",
        label: "Yes — resit AS this series and use the better AS result",
      });
    }
    if (choices.length >= 2) {
      return {
        id: "previousAsUse",
        prompt: "Do you have AS results from the last 13 months to use?",
        choices,
      };
    }
  }

  if (answers.previousAsUse === "A2_ONLY" && !answers.previousSeries) {
    const series = previousSeriesChoices(remaining.filter((option) => routeOf(option) === "STAGED"));
    if (series.length >= 2) {
      return {
        id: "previousSeries",
        prompt: "Which series are those AS results from?",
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
        prompt: "Are you taking Core or Extended?",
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
        prompt: "How will you take the practical?",
        choices: [
          { value: "PRACTICAL_TEST", label: "Practical Test" },
          { value: "ALTERNATIVE", label: "Alternative to Practical" },
        ],
      };
    }
  }

  if (!answers.practicalVariant) {
    const variants = practicalVariantChoices(remaining);
    if (variants.length >= 2) {
      return {
        id: "practicalVariant",
        prompt: "Which practical paper are you taking?",
        choices: variants,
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
    const carry = remaining.some(hasCarryForward);
    if (thisSeries && carry) {
      return {
        id: "coursework",
        prompt: "Are you submitting coursework this series, or carrying forward a previous mark?",
        choices: [
          { value: "THIS_SERIES", label: "Submit coursework this series" },
          { value: "CARRY_FORWARD", label: "Carry forward a previous mark" },
        ],
      };
    }
  }

  return null;
}

export function resolveCieGuideOption(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
): CieGuideOption | null {
  const remaining = filterCieGuideOptions(options, answers);
  return remaining.length === 1 ? remaining[0] ?? null : null;
}

export function cieGuideNeedsFallbackChoice(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
): boolean {
  const remaining = filterCieGuideOptions(options, answers);
  return remaining.length > 1 && nextCieGuideQuestion(options, answers) === null;
}

export function cieGuideQuestionNumber(
  options: CieGuideOption[],
  answers: CieGuideAnswers,
): number {
  const asked = [
    answers.qualificationGoal,
    answers.previousAsUse,
    answers.previousSeries,
    answers.tier,
    answers.practical,
    answers.practicalVariant,
    answers.coursework,
  ].filter(Boolean).length;
  return nextCieGuideQuestion(options, answers) ? asked + 1 : asked;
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
  if (answers.previousAsUse === "NONE") parts.push("Sit every paper this series");
  if (answers.previousAsUse === "A2_ONLY" && answers.previousSeries) {
    parts.push(`Using ${answers.previousSeries} AS results`);
  } else if (answers.previousAsUse === "A2_ONLY") {
    parts.push("Using previous AS results");
  }
  if (answers.previousAsUse === "RESIT_BEST") {
    parts.push("Resit AS and use the better result");
  }
  if (answers.practical === "PRACTICAL_TEST") parts.push("Practical Test");
  if (answers.practical === "ALTERNATIVE") parts.push("Alternative to Practical");
  return uniqueValues(parts).join(" · ");
}

export function cieGuideComponentLine(component: CieGuideComponent): string {
  return component.title ? `${component.code}  ${component.title}` : component.code;
}
