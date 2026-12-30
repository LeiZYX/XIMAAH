import { describe, expect, it } from "vitest";
import {
  resolveStudentExamBoardTab,
  studentExamBoardDisplayName,
  studentExamBoardSlug,
  toStudentExamBoardTab,
} from "@/lib/exam-boards/student-tabs";

const boards = [
  toStudentExamBoardTab({ id: "1", code: "AQA", name: "AQA" }),
  toStudentExamBoardTab({ id: "2", code: "CIE", name: "Cambridge International" }),
  toStudentExamBoardTab({ id: "3", code: "EDEXCEL", name: "Pearson Edexcel" }),
];

describe("student exam board tabs", () => {
  it("uses the confirmed display names and URL slugs", () => {
    expect(studentExamBoardSlug("EDEXCEL", "Pearson Edexcel")).toBe("edexcel");
    expect(studentExamBoardSlug("CIE", "Cambridge International")).toBe("cie");
    expect(studentExamBoardSlug("AQA", "AQA")).toBe("aqa");
    expect(studentExamBoardDisplayName("EDEXCEL")).toBe("Pearson Edexcel");
    expect(studentExamBoardDisplayName("CIE")).toBe("Cambridge (CIE)");
    expect(studentExamBoardDisplayName("AQA")).toBe("Oxford AQA");
  });

  it("falls back from an invalid board query to an open board, then the first configured board", () => {
    expect(
      resolveStudentExamBoardTab({
        tabs: boards,
        requestedSlug: "not-a-board",
        openBoardSlugs: ["cie"],
      })?.slug,
    ).toBe("cie");
    expect(
      resolveStudentExamBoardTab({
        tabs: boards,
        requestedSlug: "missing",
        openBoardSlugs: [],
      })?.slug,
    ).toBe("edexcel");
    expect(
      resolveStudentExamBoardTab({
        tabs: boards,
        requestedSlug: "aqa",
        openBoardSlugs: ["edexcel"],
      })?.slug,
    ).toBe("aqa");
  });
});
