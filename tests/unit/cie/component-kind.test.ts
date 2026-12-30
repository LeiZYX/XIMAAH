import { describe, expect, it } from "vitest";
import {
  carryForwardRecordLimits,
  cieComponentKindLabel,
  classifyOptionComponent,
  classifySyllabusComponent,
  optionRequiresCarryForward,
  sittingComponentCodes,
} from "@/lib/cie/component-kind";

const option = {
  componentCodes: ["12", "02", "03"],
  carryForwardComponentCodes: ["02"],
  otherComponentCodes: ["03"],
};

describe("CIE component kinds", () => {
  it("classifies examination, carry forward, and other components", () => {
    expect(classifyOptionComponent("12", option)).toBe("EXAMINATION");
    expect(classifyOptionComponent("02", option)).toBe("CARRY_FORWARD");
    expect(classifyOptionComponent("03", option)).toBe("OTHER");
  });

  it("keeps only examination sitting components", () => {
    expect(sittingComponentCodes(option)).toEqual(["12"]);
  });

  it("requires carry-forward records only when carry-forward codes exist", () => {
    expect(optionRequiresCarryForward(option)).toBe(true);
    expect(optionRequiresCarryForward({ carryForwardComponentCodes: [] })).toBe(false);
    expect(carryForwardRecordLimits(option)).toEqual({ min: 1, max: 1 });
    expect(
      carryForwardRecordLimits({
        carryForwardComponentCodes: ["71", "72"],
        carryForwardMinRecords: 1,
        carryForwardMaxRecords: 2,
      }),
    ).toEqual({ min: 1, max: 1 });
    expect(carryForwardRecordLimits({ carryForwardComponentCodes: [] })).toEqual({
      min: 0,
      max: 0,
    });
  });

  it("keeps the same kind for a component across syllabus options", () => {
    const options = [
      {
        componentCodes: ["13", "23", "33", "43"],
        carryForwardComponentCodes: [],
        otherComponentCodes: [],
      },
      {
        componentCodes: ["33", "43", "89"],
        carryForwardComponentCodes: ["89"],
        otherComponentCodes: [],
      },
    ];
    expect(classifySyllabusComponent("13", options)).toBe("EXAMINATION");
    expect(classifySyllabusComponent("89", options)).toBe("CARRY_FORWARD");
    expect(cieComponentKindLabel(classifySyllabusComponent("89", options))).toBe("Carry forward");
  });
});
