import { describe, expect, it } from "vitest";
import {
  formatCieStudentSessionWhen,
  studentCieEntryRouteLabel,
  studentCiePreviousResultsLine,
} from "@/lib/cie/student-display";

describe("CIE student display", () => {
  it("formats UTC midnight dates without a local clock time", () => {
    expect(formatCieStudentSessionWhen("2026-05-12T00:00:00.000Z", null)).toBe("2026-05-12");
    expect(formatCieStudentSessionWhen("2026-05-12T00:00:00.000Z", "09:00")).toBe(
      "2026-05-12 · 09:00",
    );
  });

  it("shows Linear, Staged, and Best of Both only for A Level paths", () => {
    expect(
      studentCieEntryRouteLabel({
        qualificationLevel: "IGCSE",
        derivedRoute: "LINEAR",
      }),
    ).toBeNull();
    expect(
      studentCieEntryRouteLabel({
        qualificationLevel: "A Level",
        derivedRoute: "STAGED",
      }),
    ).toBe("Staged");
    expect(
      studentCieEntryRouteLabel({
        qualificationLevel: "IGCSE",
        derivedRoute: "UNKNOWN",
      }),
    ).toBeNull();
  });

  it("does not say previous results are unused when the option still needs review", () => {
    expect(
      studentCiePreviousResultsLine({
        derivedRoute: "UNKNOWN",
        reviewStatus: "NEEDS_REVIEW",
        carryForwardComponentCodes: [],
      }),
    ).toBe("The Exams Office is confirming whether previous results are needed.");
    expect(
      studentCiePreviousResultsLine({
        derivedRoute: "LINEAR",
        reviewStatus: "AUTO",
        carryForwardComponentCodes: [],
      }),
    ).toBe("Previous results are not needed.");
  });
});
