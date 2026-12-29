import { describe, expect, it } from "vitest";
import {
  classifyOfficialComponent,
  findOfficialSyllabus,
  planOfficialOptionMarks,
} from "@/lib/cie/official-option-mapping";

describe("official CIE option mapping", () => {
  it("marks November 2026 9618 carry-forward codes and keeps Paper 4 as examination", () => {
    const syllabus = findOfficialSyllabus("9618");
    expect(syllabus?.options.map((row) => row.optionCode)).toEqual([
      "AY",
      "BR",
      "CY",
      "GR",
      "SY",
    ]);
    expect(classifyOfficialComponent("9618", "42")).toBe("EXAMINATION");
    expect(classifyOfficialComponent("9618", "89")).toBe("CARRY_FORWARD");
    expect(classifyOfficialComponent("9618", "98")).toBe("CARRY_FORWARD");
    expect(classifyOfficialComponent("9618", "43")).toBe("EXAMINATION");

    const staged = planOfficialOptionMarks({
      syllabusCode: "9618",
      optionCode: "GR",
      componentCodes: ["12", "22", "32", "42", "89", "98"],
    });
    expect(staged.matchedOfficialOption).toBe(true);
    expect(staged.carryForwardComponentCodes).toEqual(["89", "98"]);
    expect(staged.examinationComponentCodes).toEqual(["12", "22", "32", "42"]);
  });

  it("does not treat 9618 FU paper 43 as carry forward", () => {
    const plan = planOfficialOptionMarks({
      syllabusCode: "9618",
      optionCode: "FU",
      componentCodes: ["13", "23", "33", "43", "89", "98"],
    });
    expect(plan.matchedOfficialOption).toBe(false);
    expect(plan.carryForwardComponentCodes).toEqual(["89", "98"]);
    expect(plan.examinationComponentCodes).toEqual(["13", "23", "33", "43"]);
    expect(plan.reviewReasons.some((reason) => reason.includes("FU"))).toBe(true);
    expect(plan.reviewReasons.some((reason) => reason.includes("Paper 4 Practical"))).toBe(
      true,
    );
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
