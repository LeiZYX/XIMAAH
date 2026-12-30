import { describe, expect, it } from "vitest";
import {
  cieGuideBestOfBothSelectionValid,
  cieGuideHasNoMatch,
  cieGuideNeedsEoConfirmation,
  cieGuideNeedsFallbackChoice,
  filterCieGuideOptions,
  nextCieGuideQuestion,
  pruneCieGuideAnswers,
  resolveCieGuideOption,
  type CieGuideOption,
} from "@/lib/cie/registration-guide";
import { formatCiePreviousSeriesLabel } from "@/lib/cie/previous-series-label";

function component(
  code: string,
  title: string,
  kind: "EXAMINATION" | "CARRY_FORWARD" | "OTHER" = "EXAMINATION",
) {
  return { code, title, kind };
}

function option(
  partial: Partial<CieGuideOption> & Pick<CieGuideOption, "optionCode" | "componentCodes">,
): CieGuideOption {
  return {
    syllabusCode: "0000",
    carryForwardComponentCodes: [],
    otherComponentCodes: [],
    asLevelOnly: false,
    derivedRoute: "LINEAR",
    allowedPreviousSeries: [],
    qualificationLevel: "IGCSE",
    components: [],
    ...partial,
  };
}

const june9618: CieGuideOption[] = [
  option({
    syllabusCode: "9618",
    optionCode: "AZ",
    qualificationLevel: "A Level",
    derivedRoute: "LINEAR",
    componentCodes: ["13", "23", "33", "43"],
    components: [
      component("13", "Theory Fundamentals 13"),
      component("23", "Fundamental Problem Solving & Programming Skills 23"),
      component("33", "Advanced Theory 33"),
      component("43", "Practical 43"),
    ],
  }),
  option({
    syllabusCode: "9618",
    optionCode: "BZ",
    qualificationLevel: "A Level",
    derivedRoute: "STAGED",
    allowedPreviousSeries: ["June"],
    componentCodes: ["33", "43", "89"],
    carryForwardComponentCodes: ["89"],
    components: [
      component("33", "Advanced Theory 33"),
      component("43", "Practical 43"),
      component("89", "June AS Mark (13, 23) Carried Forward", "CARRY_FORWARD"),
    ],
  }),
  option({
    syllabusCode: "9618",
    optionCode: "CU",
    qualificationLevel: "A Level",
    derivedRoute: "STAGED",
    allowedPreviousSeries: ["November"],
    componentCodes: ["33", "43", "98"],
    carryForwardComponentCodes: ["98"],
    components: [
      component("33", "Advanced Theory 33"),
      component("43", "Practical 43"),
      component("98", "November AS Mark (12, 22) Carried Forward", "CARRY_FORWARD"),
    ],
  }),
  option({
    syllabusCode: "9618",
    optionCode: "FU",
    qualificationLevel: "A Level",
    derivedRoute: "BEST_OF_BOTH",
    allowedPreviousSeries: ["June", "November"],
    componentCodes: ["13", "23", "33", "43", "89", "98"],
    carryForwardComponentCodes: ["89", "98"],
    components: [
      component("13", "Theory Fundamentals 13"),
      component("23", "Fundamental Problem Solving & Programming Skills 23"),
      component("33", "Advanced Theory 33"),
      component("43", "Practical 43"),
      component("89", "June AS Mark (13, 23) Carried Forward", "CARRY_FORWARD"),
      component("98", "November AS Mark (12, 22) Carried Forward", "CARRY_FORWARD"),
    ],
  }),
  option({
    syllabusCode: "9618",
    optionCode: "SZ",
    qualificationLevel: "A Level",
    derivedRoute: "AS_ONLY",
    asLevelOnly: true,
    componentCodes: ["13", "23"],
    components: [
      component("13", "Theory Fundamentals 13"),
      component("23", "Fundamental Problem Solving & Programming Skills 23"),
    ],
  }),
];

const june0610: CieGuideOption[] = [
  option({
    syllabusCode: "0610",
    optionCode: "BY",
    componentCodes: ["22", "42", "52"],
    components: [
      component("22", "Multiple Choice (Extended) 22"),
      component("42", "Theory (Extended) 42"),
      component("52", "Practical Test 52"),
    ],
  }),
  option({
    syllabusCode: "0610",
    optionCode: "CY",
    componentCodes: ["22", "42", "62"],
    components: [
      component("22", "Multiple Choice (Extended) 22"),
      component("42", "Theory (Extended) 42"),
      component("62", "Alternative to Practical 62"),
    ],
  }),
  option({
    syllabusCode: "0610",
    optionCode: "FY",
    componentCodes: ["12", "32", "52"],
    components: [
      component("12", "Multiple Choice (Core) 12"),
      component("32", "Theory (Core) 32"),
      component("52", "Practical Test 52"),
    ],
  }),
  option({
    syllabusCode: "0610",
    optionCode: "GY",
    componentCodes: ["12", "32", "62"],
    components: [
      component("12", "Multiple Choice (Core) 12"),
      component("32", "Theory (Core) 32"),
      component("62", "Alternative to Practical 62"),
    ],
  }),
];

const november0610: CieGuideOption[] = [
  option({
    syllabusCode: "0610",
    optionCode: "BZ",
    componentCodes: ["23", "43", "53"],
    components: [
      component("23", "Multiple Choice (Extended) 23"),
      component("43", "Theory (Extended) 43"),
      component("53", "Practical Test 53"),
    ],
  }),
  option({
    syllabusCode: "0610",
    optionCode: "CZ",
    componentCodes: ["23", "43", "63"],
    components: [
      component("23", "Multiple Choice (Extended) 23"),
      component("43", "Theory (Extended) 43"),
      component("63", "Alternative to Practical 63"),
    ],
  }),
  option({
    syllabusCode: "0610",
    optionCode: "FZ",
    componentCodes: ["13", "33", "53"],
    components: [
      component("13", "Multiple Choice (Core) 13"),
      component("33", "Theory (Core) 33"),
      component("53", "Practical Test 53"),
    ],
  }),
  option({
    syllabusCode: "0610",
    optionCode: "GZ",
    componentCodes: ["13", "33", "63"],
    components: [
      component("13", "Multiple Choice (Core) 13"),
      component("33", "Theory (Core) 33"),
      component("63", "Alternative to Practical 63"),
    ],
  }),
];

const june0580: CieGuideOption[] = [
  option({
    syllabusCode: "0580",
    optionCode: "AZ",
    componentCodes: ["13", "33"],
    components: [
      component("13", "Paper 13 Non-calculator (Core)"),
      component("33", "Paper 33 Calculator (Core)"),
    ],
  }),
  option({
    syllabusCode: "0580",
    optionCode: "BZ",
    componentCodes: ["23", "43"],
    components: [
      component("23", "Paper 23 Non-calculator (Extended)"),
      component("43", "Paper 43 Calculator (Extended)"),
    ],
  }),
];

const june9700: CieGuideOption[] = [
  option({
    syllabusCode: "9700",
    optionCode: "AC",
    qualificationLevel: "A Level",
    derivedRoute: "LINEAR",
    componentCodes: ["14", "24", "37", "44", "54"],
    components: [
      component("14", "Multiple Choice 14"),
      component("24", "AS Level Structured Questions 24"),
      component("37", "Advanced Practical Skills 37"),
      component("44", "A Level Structured Questions 44"),
      component("54", "Planning, Analysis & Evaluation 54"),
    ],
  }),
  option({
    syllabusCode: "9700",
    optionCode: "HC",
    qualificationLevel: "A Level",
    derivedRoute: "LINEAR",
    componentCodes: ["14", "24", "38", "44", "54"],
    components: [
      component("14", "Multiple Choice 14"),
      component("24", "AS Level Structured Questions 24"),
      component("38", "Advanced Practical Skills 38"),
      component("44", "A Level Structured Questions 44"),
      component("54", "Planning, Analysis & Evaluation 54"),
    ],
  }),
  option({
    syllabusCode: "9700",
    optionCode: "BC",
    qualificationLevel: "A Level",
    derivedRoute: "STAGED",
    allowedPreviousSeries: ["June"],
    componentCodes: ["44", "54", "62", "63"],
    carryForwardComponentCodes: ["62", "63"],
    components: [
      component("44", "A Level Structured Questions 44"),
      component("54", "Planning, Analysis & Evaluation 54"),
      component("62", "June AS Mark (14, 24, 37) Carried Forward", "CARRY_FORWARD"),
      component("63", "June AS Mark (14, 24, 38) Carried Forward", "CARRY_FORWARD"),
    ],
  }),
  option({
    syllabusCode: "9700",
    optionCode: "CC",
    qualificationLevel: "A Level",
    derivedRoute: "STAGED",
    allowedPreviousSeries: ["November"],
    componentCodes: ["44", "54", "72", "73"],
    carryForwardComponentCodes: ["72", "73"],
    components: [
      component("44", "A Level Structured Questions 44"),
      component("54", "Planning, Analysis & Evaluation 54"),
      component("72", "November AS Mark (14, 24, 37) Carried Forward", "CARRY_FORWARD"),
      component("73", "November AS Mark (14, 24, 38) Carried Forward", "CARRY_FORWARD"),
    ],
  }),
  option({
    syllabusCode: "9700",
    optionCode: "DC",
    qualificationLevel: "A Level",
    derivedRoute: "BEST_OF_BOTH",
    allowedPreviousSeries: ["June", "November"],
    componentCodes: ["14", "24", "37", "44", "54", "62", "63", "72", "73"],
    carryForwardComponentCodes: ["62", "63", "72", "73"],
    components: [
      component("14", "Multiple Choice 14"),
      component("24", "AS Level Structured Questions 24"),
      component("37", "Advanced Practical Skills 37"),
      component("44", "A Level Structured Questions 44"),
      component("54", "Planning, Analysis & Evaluation 54"),
      component("62", "June AS Mark (14, 24, 37) Carried Forward", "CARRY_FORWARD"),
      component("63", "June AS Mark (14, 24, 38) Carried Forward", "CARRY_FORWARD"),
      component("72", "November AS Mark (14, 24, 37) Carried Forward", "CARRY_FORWARD"),
      component("73", "November AS Mark (14, 24, 38) Carried Forward", "CARRY_FORWARD"),
    ],
  }),
  option({
    syllabusCode: "9700",
    optionCode: "IC",
    qualificationLevel: "A Level",
    derivedRoute: "BEST_OF_BOTH",
    allowedPreviousSeries: ["June", "November"],
    componentCodes: ["14", "24", "38", "44", "54", "62", "63", "72", "73"],
    carryForwardComponentCodes: ["62", "63", "72", "73"],
    components: [
      component("14", "Multiple Choice 14"),
      component("24", "AS Level Structured Questions 24"),
      component("38", "Advanced Practical Skills 38"),
      component("44", "A Level Structured Questions 44"),
      component("54", "Planning, Analysis & Evaluation 54"),
      component("62", "June AS Mark (14, 24, 37) Carried Forward", "CARRY_FORWARD"),
      component("63", "June AS Mark (14, 24, 38) Carried Forward", "CARRY_FORWARD"),
      component("72", "November AS Mark (14, 24, 37) Carried Forward", "CARRY_FORWARD"),
      component("73", "November AS Mark (14, 24, 38) Carried Forward", "CARRY_FORWARD"),
    ],
  }),
  option({
    syllabusCode: "9700",
    optionCode: "S7",
    qualificationLevel: "A Level",
    derivedRoute: "AS_ONLY",
    asLevelOnly: true,
    componentCodes: ["14", "24", "37"],
    components: [
      component("14", "Multiple Choice 14"),
      component("24", "AS Level Structured Questions 24"),
      component("37", "Advanced Practical Skills 37"),
    ],
  }),
  option({
    syllabusCode: "9700",
    optionCode: "S8",
    qualificationLevel: "A Level",
    derivedRoute: "AS_ONLY",
    asLevelOnly: true,
    componentCodes: ["14", "24", "38"],
    components: [
      component("14", "Multiple Choice 14"),
      component("24", "AS Level Structured Questions 24"),
      component("38", "Advanced Practical Skills 38"),
    ],
  }),
];

describe("CIE registration guide", () => {
  it("maps 9618 student answers to the official option without using option codes as questions", () => {
    expect(nextCieGuideQuestion(june9618, {})?.id).toBe("qualificationGoal");
    expect(nextCieGuideQuestion(june9618, { qualificationGoal: "A_LEVEL" })?.prompt).toBe(
      "How would you like to complete your A Level?",
    );
    expect(resolveCieGuideOption(june9618, { qualificationGoal: "AS" })?.optionCode).toBe("SZ");
    expect(
      resolveCieGuideOption(june9618, {
        qualificationGoal: "A_LEVEL",
        previousAsUse: "NONE",
      })?.optionCode,
    ).toBe("AZ");
    expect(
      nextCieGuideQuestion(june9618, {
        qualificationGoal: "A_LEVEL",
        previousAsUse: "A2_ONLY",
      })?.id,
    ).toBe("previousSeries");
    expect(
      nextCieGuideQuestion(
        june9618,
        { qualificationGoal: "A_LEVEL", previousAsUse: "A2_ONLY" },
        { name: "June 2027", year: 2027 },
      )?.choices.map((choice) => choice.label),
    ).toEqual(["June 2026", "November 2026"]);
    expect(
      resolveCieGuideOption(june9618, {
        qualificationGoal: "A_LEVEL",
        previousAsUse: "A2_ONLY",
        previousSeries: "June",
      })?.optionCode,
    ).toBe("BZ");
    expect(
      resolveCieGuideOption(june9618, {
        qualificationGoal: "A_LEVEL",
        previousAsUse: "A2_ONLY",
        previousSeries: "November",
      })?.optionCode,
    ).toBe("CU");
    expect(
      resolveCieGuideOption(june9618, {
        qualificationGoal: "A_LEVEL",
        previousAsUse: "RESIT_BEST",
      })?.optionCode,
    ).toBe("FU");
  });

  it("maps IGCSE science answers from official Core, Extended, and practical titles", () => {
    expect(nextCieGuideQuestion(june0610, {})?.id).toBe("tier");
    expect(
      resolveCieGuideOption(june0610, { tier: "EXTENDED", practical: "PRACTICAL_TEST" })?.optionCode,
    ).toBe("BY");
    expect(
      resolveCieGuideOption(june0610, { tier: "CORE", practical: "ALTERNATIVE" })?.optionCode,
    ).toBe("GY");
  });

  it("still maps November IGCSE science options when paper numbers differ", () => {
    expect(
      resolveCieGuideOption(november0610, { tier: "EXTENDED", practical: "ALTERNATIVE" })
        ?.optionCode,
    ).toBe("CZ");
    expect(
      resolveCieGuideOption(november0610, { tier: "CORE", practical: "PRACTICAL_TEST" })?.optionCode,
    ).toBe("FZ");
  });

  it("asks only Core or Extended for 0580 and keeps both maths papers together", () => {
    expect(nextCieGuideQuestion(june0580, {})?.id).toBe("tier");
    expect(resolveCieGuideOption(june0580, { tier: "CORE" })?.componentCodes).toEqual(["13", "33"]);
    expect(resolveCieGuideOption(june0580, { tier: "EXTENDED" })?.optionCode).toBe("BZ");
  });

  it("does not ask students to choose a practical paper variant", () => {
    expect(resolveCieGuideOption(june9700, { qualificationGoal: "AS" })).toBeNull();
    expect(nextCieGuideQuestion(june9700, { qualificationGoal: "AS" })).toBeNull();
    expect(cieGuideNeedsEoConfirmation(june9700, { qualificationGoal: "AS" })).toBe(true);
    expect(
      nextCieGuideQuestion(june9700, {
        qualificationGoal: "A_LEVEL",
        previousAsUse: "A2_ONLY",
        previousSeries: "June",
      }),
    ).toBeNull();
    expect(
      resolveCieGuideOption(june9700, {
        qualificationGoal: "A_LEVEL",
        previousAsUse: "A2_ONLY",
        previousSeries: "June",
      })?.optionCode,
    ).toBe("BC");
    expect(
      cieGuideNeedsEoConfirmation(june9700, {
        qualificationGoal: "A_LEVEL",
        previousAsUse: "NONE",
      }),
    ).toBe(true);
  });

  it("asks Best of Both students which eligible previous series they have", () => {
    expect(
      nextCieGuideQuestion(
        june9618,
        { qualificationGoal: "A_LEVEL", previousAsUse: "RESIT_BEST" },
        { name: "June 2027", year: 2027 },
      ),
    ).toMatchObject({
      id: "previousSeriesList",
      multiple: true,
      prompt: "Which eligible previous AS results do you have?",
    });
    const fu = resolveCieGuideOption(june9618, {
      qualificationGoal: "A_LEVEL",
      previousAsUse: "RESIT_BEST",
    });
    expect(fu?.optionCode).toBe("FU");
    expect(cieGuideBestOfBothSelectionValid(fu!, ["June"])).toBe(true);
    expect(cieGuideBestOfBothSelectionValid(fu!, ["June", "November"])).toBe(true);
    expect(cieGuideBestOfBothSelectionValid(fu!, [])).toBe(false);
  });

  it("does not ask 9618 wizard questions when official titles and stored routes are missing", () => {
    const untitled = [
      option({
        syllabusCode: "9618",
        optionCode: "AZ",
        qualificationLevel: null,
        derivedRoute: "UNKNOWN",
        componentCodes: ["13", "23", "33", "43"],
        components: [
          { code: "13", title: null, kind: "EXAMINATION" },
          { code: "23", title: null, kind: "EXAMINATION" },
          { code: "33", title: null, kind: "EXAMINATION" },
          { code: "43", title: null, kind: "EXAMINATION" },
        ],
      }),
      option({
        syllabusCode: "9618",
        optionCode: "BZ",
        qualificationLevel: null,
        derivedRoute: "UNKNOWN",
        componentCodes: ["33", "43", "89"],
        carryForwardComponentCodes: ["89"],
        components: [
          { code: "33", title: null, kind: "EXAMINATION" },
          { code: "43", title: null, kind: "EXAMINATION" },
          { code: "89", title: null, kind: "CARRY_FORWARD" },
        ],
      }),
      option({
        syllabusCode: "9618",
        optionCode: "CU",
        qualificationLevel: null,
        derivedRoute: "UNKNOWN",
        componentCodes: ["33", "43", "98"],
        carryForwardComponentCodes: ["98"],
        components: [
          { code: "33", title: null, kind: "EXAMINATION" },
          { code: "43", title: null, kind: "EXAMINATION" },
          { code: "98", title: null, kind: "CARRY_FORWARD" },
        ],
      }),
      option({
        syllabusCode: "9618",
        optionCode: "FU",
        qualificationLevel: null,
        derivedRoute: "UNKNOWN",
        componentCodes: ["13", "23", "33", "43", "89", "98"],
        carryForwardComponentCodes: ["89", "98"],
        components: [
          { code: "13", title: null, kind: "EXAMINATION" },
          { code: "23", title: null, kind: "EXAMINATION" },
          { code: "33", title: null, kind: "EXAMINATION" },
          { code: "43", title: null, kind: "EXAMINATION" },
          { code: "89", title: null, kind: "CARRY_FORWARD" },
          { code: "98", title: null, kind: "CARRY_FORWARD" },
        ],
      }),
      option({
        syllabusCode: "9618",
        optionCode: "SZ",
        qualificationLevel: null,
        derivedRoute: "UNKNOWN",
        componentCodes: ["13", "23"],
        components: [
          { code: "13", title: null, kind: "EXAMINATION" },
          { code: "23", title: null, kind: "EXAMINATION" },
        ],
      }),
    ];

    expect(nextCieGuideQuestion(untitled, {})).toBeNull();
    expect(resolveCieGuideOption(untitled, { qualificationGoal: "AS" })).toBeNull();
    expect(cieGuideHasNoMatch(untitled, {})).toBe(true);
  });

  it("sends remaining indistinguishable options to EO instead of a student fallback", () => {
    const unclear = [
      option({ optionCode: "AY", componentCodes: ["12"], components: [component("12", "Paper 12")] }),
      option({ optionCode: "BY", componentCodes: ["22"], components: [component("22", "Paper 22")] }),
    ];
    expect(cieGuideNeedsFallbackChoice(unclear, {})).toBe(true);
    expect(cieGuideNeedsEoConfirmation(unclear, {})).toBe(true);
    expect(filterCieGuideOptions(unclear, {})).toHaveLength(2);
  });

  it("auto-selects the only remaining staged previous series", () => {
    const juneOnly = june9618.filter((row) => row.optionCode !== "CU");
    expect(
      resolveCieGuideOption(juneOnly, {
        qualificationGoal: "A_LEVEL",
        previousAsUse: "A2_ONLY",
      })?.optionCode,
    ).toBe("BZ");
    expect(
      nextCieGuideQuestion(juneOnly, {
        qualificationGoal: "A_LEVEL",
        previousAsUse: "A2_ONLY",
      }),
    ).toBeNull();
  });

  it("formats previous series with year and month from the current series", () => {
    expect(formatCiePreviousSeriesLabel("June", { name: "June 2027", year: 2027 })).toBe("June 2026");
    expect(formatCiePreviousSeriesLabel("November", { name: "June 2027", year: 2027 })).toBe(
      "November 2026",
    );
    expect(formatCiePreviousSeriesLabel("June", { name: "November 2026", year: 2026 })).toBe(
      "June 2026",
    );
  });

  it("clears later answers that no longer apply after an earlier answer changes", () => {
    const pruned = pruneCieGuideAnswers(june9618, {
      qualificationGoal: "AS",
      previousAsUse: "A2_ONLY",
      previousSeries: "June",
    });
    expect(pruned.qualificationGoal).toBe("AS");
    expect(pruned.previousAsUse).toBeUndefined();
    expect(pruned.previousSeries).toBeUndefined();
  });
});
