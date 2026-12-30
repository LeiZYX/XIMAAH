import { describe, expect, it } from "vitest";
import {
  groupExamsByBoardAndSubject,
  type StudentRegistrationRow,
} from "@/lib/registrations/student-groups";

function registration(
  overrides: Partial<StudentRegistrationRow> & {
    id: string;
    boardCode: string;
    boardName: string;
    subjectName: string;
    subjectCode: string;
    paperCode: string;
    syllabusCode?: string;
    optionCode?: string;
  },
): StudentRegistrationRow {
  return {
    id: overrides.id,
    status: "ACTIVE",
    updatedAt: "2026-12-30T00:00:00.000Z",
    lockedAt: null,
    examBoard: { id: overrides.boardCode, name: overrides.boardName, code: overrides.boardCode },
    examSeries: { name: "May 2027", year: 2027 },
    subject: { name: overrides.subjectName, code: overrides.subjectCode },
    cieAssignment: overrides.syllabusCode
      ? {
          syllabusCode: overrides.syllabusCode,
          optionCode: overrides.optionCode ?? "AY",
          cashInRequested: false,
          componentCodes: [],
        }
      : null,
    paper: { code: overrides.paperCode, title: overrides.subjectName },
    examSession: { date: "2027-05-10T00:00:00.000Z", startTime: "09:00" },
    registrationWindow: {
      id: "window-1",
      title: "May 2027",
      status: "OPEN",
      studentRegistrationOpenAt: "2026-12-01T00:00:00.000Z",
      studentRegistrationCloseAt: "2027-02-01T00:00:00.000Z",
      registrationCloseAt: "2027-02-15T00:00:00.000Z",
    },
  };
}

describe("student registration subject groups", () => {
  it("keeps Cambridge syllabi with the same subject name in separate groups", () => {
    const groups = groupExamsByBoardAndSubject([
      registration({
        id: "0478-22",
        boardCode: "CIE",
        boardName: "Cambridge International",
        subjectName: "Computer Science",
        subjectCode: "0478",
        paperCode: "0478/22",
        syllabusCode: "0478",
        optionCode: "AY",
      }),
      registration({
        id: "9618-33",
        boardCode: "CIE",
        boardName: "Cambridge International",
        subjectName: "Computer Science",
        subjectCode: "9618",
        paperCode: "9618/33",
        syllabusCode: "9618",
        optionCode: "AZ",
      }),
    ]);

    expect(groups).toHaveLength(1);
    expect(groups[0]?.subjects.map((subject) => subject.groupKey)).toEqual(["0478", "9618"]);
    expect(groups[0]?.subjects[0]?.exams.map((exam) => exam.paper.code)).toEqual(["0478/22"]);
    expect(groups[0]?.subjects[1]?.exams.map((exam) => exam.paper.code)).toEqual(["9618/33"]);
  });

  it("still groups Edexcel papers by subject name", () => {
    const groups = groupExamsByBoardAndSubject([
      registration({
        id: "bio-1",
        boardCode: "EDEXCEL",
        boardName: "Pearson Edexcel",
        subjectName: "Biology",
        subjectCode: "9BI0",
        paperCode: "9BI0/01",
      }),
      registration({
        id: "bio-2",
        boardCode: "EDEXCEL",
        boardName: "Pearson Edexcel",
        subjectName: "Biology",
        subjectCode: "9BI0",
        paperCode: "9BI0/02",
      }),
    ]);

    expect(groups[0]?.subjects).toHaveLength(1);
    expect(groups[0]?.subjects[0]?.groupKey).toBe("Biology");
    expect(groups[0]?.subjects[0]?.exams).toHaveLength(2);
  });
});
