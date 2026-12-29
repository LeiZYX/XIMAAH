import { describe, expect, it } from "vitest";
import {
  carryForwardRecordLimits,
  classifyOptionComponent,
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

  it("keeps sitting components and drops carry-forward papers", () => {
    expect(sittingComponentCodes(option)).toEqual(["12", "03"]);
  });

  it("requires carry-forward records only when carry-forward codes exist", () => {
    expect(optionRequiresCarryForward(option)).toBe(true);
    expect(optionRequiresCarryForward({ carryForwardComponentCodes: [] })).toBe(false);
    expect(carryForwardRecordLimits(option)).toEqual({ min: 1, max: 1 });
    expect(carryForwardRecordLimits({ carryForwardComponentCodes: [] })).toEqual({
      min: 0,
      max: 0,
    });
  });
});
