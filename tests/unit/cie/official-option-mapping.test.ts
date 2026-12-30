import { describe, expect, it } from "vitest";
import {
  classifyOfficialComponent,
  findOfficialSyllabus,
  planOfficialOptionMarks,
} from "@/lib/cie/official-option-mapping";

describe("official CIE option mapping", () => {
  it("classifies stored official titles for a staged syllabus without code-prefix rules", () => {
    const syllabus = findOfficialSyllabus("9618");
    expect(syllabus?.stagedAssessment).toBe(true);
    const practical = Object.values(syllabus?.components ?? {}).find((row) =>
      /practical/i.test(row.title),
    );
    const carried = Object.values(syllabus?.components ?? {}).filter((row) =>
      /carried forward/i.test(row.title),
    );
    expect(practical?.duration).toBeTruthy();
    expect(classifyOfficialComponent("9618", Object.keys(syllabus?.components ?? {}).find((code) =>
      /practical/i.test(syllabus?.components[code]?.title ?? ""),
    ) ?? "")).toBe("EXAMINATION");
    expect(carried.length).toBeGreaterThan(0);
    for (const component of carried) {
      const code = Object.entries(syllabus?.components ?? {}).find(([, row]) => row === component)?.[0];
      expect(classifyOfficialComponent("9618", code ?? "")).toBe("CARRY_FORWARD");
    }
    expect(classifyOfficialComponent("9618", "missing-title-code")).toBeNull();

    const stagedOption = syllabus?.options.find((row) =>
      row.componentCodes.some((code) =>
        /carried forward/i.test(syllabus.components[code]?.title ?? ""),
      ),
    );
    const staged = planOfficialOptionMarks({
      syllabusCode: "9618",
      optionCode: stagedOption?.optionCode ?? "",
      componentCodes: stagedOption?.componentCodes ?? [],
    });
    expect(staged.matchedOfficialOption).toBe(true);
    expect(staged.carryForwardComponentCodes.length).toBeGreaterThan(0);
    expect(staged.examinationComponentCodes.length).toBeGreaterThan(0);
  });

  it("leaves a component unclassified when the official title is missing", () => {
    const plan = planOfficialOptionMarks({
      syllabusCode: "9618",
      optionCode: "UNLISTED",
      componentCodes: ["13", "23", "33", "43"],
    });
    expect(plan.matchedOfficialOption).toBe(false);
    expect(plan.unknownComponentCodes).toEqual(["13", "23", "33", "43"]);
    expect(plan.examinationComponentCodes).toEqual([]);
    expect(plan.reviewReasons.some((reason) => reason.includes("UNLISTED"))).toBe(true);
  });

  it("marks coursework as other assessment and carried-forward coursework separately", () => {
    const current = planOfficialOptionMarks({
      syllabusCode: "0600",
      optionCode: "AY",
      componentCodes: ["12", "02"],
    });
    expect(current.otherComponentCodes).toEqual(["02"]);
    expect(current.carryForwardComponentCodes).toEqual([]);

    const carried = planOfficialOptionMarks({
      syllabusCode: "0600",
      optionCode: "BY",
      componentCodes: ["12", "82"],
    });
    expect(carried.carryForwardComponentCodes).toEqual(["82"]);
    expect(carried.otherComponentCodes).toEqual([]);
  });
});
