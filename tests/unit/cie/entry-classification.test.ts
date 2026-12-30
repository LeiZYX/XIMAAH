import { describe, expect, it } from "vitest";
import {
  classifyCieOption,
  classifyOfficialComponentKind,
  optionVisibleToStudents,
  parseAllowedPreviousSeries,
} from "@/lib/cie/entry-classification";
import { buildCieOptionGuide } from "@/lib/cie/option-guide";
import { parseOfficialCatalogueCsv } from "@/lib/cie/official-catalogue-parse";

describe("CIE entry classification from official titles", () => {
  it("classifies carry forward from the official title, not the component code", () => {
    expect(
      classifyOfficialComponentKind({
        title: "June AS Mark Carried Forward",
        duration: "-",
      }),
    ).toBe("CARRY_FORWARD");
    expect(
      classifyOfficialComponentKind({
        title: "Practical examination",
        duration: "2h30m",
      }),
    ).toBe("EXAMINATION");
    expect(
      classifyOfficialComponentKind({
        title: "Coursework",
        duration: "-",
      }),
    ).toBe("OTHER");
    expect(classifyOfficialComponentKind({ title: null, duration: "1h" })).toBe("UNKNOWN");
  });

  it("does not treat a high numeric component code as carry forward without a carried-forward title", () => {
    expect(
      classifyOfficialComponentKind({
        title: "Additional practical paper",
        duration: "2h",
      }),
    ).toBe("EXAMINATION");
  });

  it("parses allowed previous series from carry-forward titles", () => {
    expect(parseAllowedPreviousSeries("June AS Mark Carried Forward")).toEqual(["June"]);
    expect(parseAllowedPreviousSeries("November AS Mark Carried Forward")).toEqual(["November"]);
    expect(parseAllowedPreviousSeries("March AS Mark Carried Forward")).toEqual(["March"]);
  });

  it("classifies linear, AS Level, staged, and best of both from titles and combination", () => {
    const linear = classifyCieOption({
      componentCodes: ["11", "21"],
      components: [
        { componentCode: "11", title: "Written paper one", duration: "1h30m" },
        { componentCode: "21", title: "Written paper two", duration: "2h" },
      ],
    });
    expect(linear.route).toBe("LINEAR");
    expect(linear.needsReview).toBe(false);
    expect(linear.carryForwardComponentCodes).toEqual([]);

    const asOnly = classifyCieOption({
      componentCodes: ["12", "22"],
      asLevelOnly: true,
      components: [
        { componentCode: "12", title: "AS Level paper one", duration: "1h" },
        { componentCode: "22", title: "AS Level paper two", duration: "1h45m" },
      ],
    });
    expect(asOnly.route).toBe("AS_ONLY");

    const staged = classifyCieOption({
      componentCodes: ["31", "71"],
      components: [
        { componentCode: "31", title: "A Level written paper", duration: "1h30m" },
        { componentCode: "71", title: "June AS Mark Carried Forward", duration: "-" },
      ],
    });
    expect(staged.route).toBe("STAGED");
    expect(staged.allowedPreviousSeries).toEqual(["June"]);
    expect(staged.carryForwardComponentCodes).toEqual(["71"]);

    const bestOfBoth = classifyCieOption({
      componentCodes: ["41", "72", "73"],
      components: [
        { componentCode: "41", title: "A Level written paper", duration: "1h30m" },
        { componentCode: "72", title: "June AS Mark Carried Forward", duration: "-" },
        { componentCode: "73", title: "November AS Mark Carried Forward", duration: "-" },
      ],
    });
    expect(bestOfBoth.route).toBe("BEST_OF_BOTH");
    expect(bestOfBoth.allowedPreviousSeries).toEqual(["June", "November"]);
  });

  it("marks missing titles and coursework carry forward as needing review", () => {
    const missing = classifyCieOption({
      componentCodes: ["51"],
      components: [{ componentCode: "51", title: null, duration: "1h" }],
    });
    expect(missing.route).toBe("UNKNOWN");
    expect(missing.needsReview).toBe(true);

    const coursework = classifyCieOption({
      componentCodes: ["61", "81"],
      components: [
        { componentCode: "61", title: "Written paper", duration: "1h45m" },
        { componentCode: "81", title: "June Coursework Mark Carried Forward", duration: "-" },
      ],
    });
    expect(coursework.needsReview).toBe(true);
    expect(coursework.carryForwardComponentCodes).toEqual(["81"]);
  });

  it("hides incomplete or unconfirmed options from students", () => {
    expect(
      optionVisibleToStudents({
        reviewStatus: "NEEDS_REVIEW",
        officialComponentSnapshot: { X1: { title: null } },
      }),
    ).toBe(false);
    expect(
      optionVisibleToStudents({
        reviewStatus: "AUTO",
        officialComponentSnapshot: { X1: { title: null } },
      }),
    ).toBe(false);
    expect(
      optionVisibleToStudents({
        reviewStatus: "NEEDS_REVIEW",
        officialComponentSnapshot: { CW: { title: "Coursework Mark Carried Forward" } },
      }),
    ).toBe(false);
    expect(
      optionVisibleToStudents({
        reviewStatus: "EO_CONFIRMED",
        officialComponentSnapshot: { CW: { title: "Coursework Mark Carried Forward" } },
      }),
    ).toBe(true);
  });

  it("builds a Best of Both guide that asks for at least one previous AS result", () => {
    const guide = buildCieOptionGuide({
      route: "BEST_OF_BOTH",
      allowedPreviousSeries: ["June", "November"],
      components: [
        { code: "C1", title: "A Level written paper", kind: "EXAMINATION" },
        { code: "CFJ", title: "June AS Mark Carried Forward", kind: "CARRY_FORWARD" },
        { code: "CFN", title: "November AS Mark Carried Forward", kind: "CARRY_FORWARD" },
      ],
    });
    expect(guide.previousResultsNeeded).toBe(true);
    expect(guide.lines.some((line) => line.includes("at least one valid previous AS result"))).toBe(
      true,
    );
  });

  it("parses structured official CSV without using component-code prefixes", () => {
    const payload = parseOfficialCatalogueCsv(
      [
        "syllabusCode,optionCode,componentCode,title,duration,weighting,asLevelOnly",
        "SUBJ,OPT1,11,Written paper,1h30m,50%,false",
        "SUBJ,OPT1,71,June AS Mark Carried Forward,-,50%,false",
      ].join("\n"),
    );
    expect(payload.syllabuses[0]?.options[0]?.componentCodes).toEqual(["11", "71"]);
    const components = payload.syllabuses[0]?.components;
    expect(Array.isArray(components) && components[1]?.title).toContain("Carried Forward");
  });
});
