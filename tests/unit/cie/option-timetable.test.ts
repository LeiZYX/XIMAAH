import { describe, expect, it } from "vitest";
import {
  cieSessionAmPm,
  collectCiePracticalVariants,
  countMissingCieExaminationComponents,
  enrichCieOptionComponentTimetable,
  indexCieTimetableSessions,
  isCiePracticalTestTitle,
} from "@/lib/cie/option-timetable";

const sessions = indexCieTimetableSessions([
  {
    syllabusCode: "0417",
    subjectId: "sub-0417",
    componentCode: "0417/21",
    date: new Date("2027-06-08T00:00:00.000Z"),
    startTime: "09:00",
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
  },
  {
    syllabusCode: "0417",
    subjectId: "sub-0417",
    componentCode: "22",
    date: new Date("2027-06-10T00:00:00.000Z"),
    startTime: "13:30",
    updatedAt: new Date("2026-12-01T00:00:00.000Z"),
  },
]);

describe("CIE option timetable", () => {
  it("maps start times to AM or PM", () => {
    expect(cieSessionAmPm("09:00")).toBe("AM");
    expect(cieSessionAmPm("13:30")).toBe("PM");
    expect(cieSessionAmPm(null)).toBeNull();
  });

  it("recognises practical test titles", () => {
    expect(isCiePracticalTestTitle("Practical Test 21")).toBe(true);
    expect(isCiePracticalTestTitle("Alternative to Practical 62")).toBe(false);
  });

  it("attaches examination dates and leaves carry forward unmarked for sitting", () => {
    const components = enrichCieOptionComponentTimetable(
      {
        syllabusCode: "0417",
        subjectId: "sub-0417",
        components: [
          {
            code: "21",
            title: "Practical Test 21",
            duration: "2h15m",
            weighting: "30%",
            kind: "EXAMINATION",
          },
          {
            code: "31",
            title: "Practical Test 31",
            duration: "2h15m",
            weighting: "30%",
            kind: "EXAMINATION",
          },
          {
            code: "89",
            title: "June AS Mark Carried Forward",
            duration: "-",
            weighting: null,
            kind: "CARRY_FORWARD",
          },
        ],
      },
      sessions,
    );

    expect(components[0]).toMatchObject({
      date: "2027-06-08",
      session: "AM",
      timetableStatus: "OK",
    });
    expect(components[1]).toMatchObject({
      date: null,
      session: null,
      timetableStatus: "MISSING",
    });
    expect(components[2]).toMatchObject({
      date: null,
      session: null,
      timetableStatus: "NOT_SITTING",
    });
  });

  it("collects practical variants only when a syllabus has two or more practical tests", () => {
    const variants = collectCiePracticalVariants([
      {
        syllabusCode: "0417",
        syllabusTitle: "Information & Communication Technology",
        components: [
          {
            code: "21",
            title: "Practical Test 21",
            duration: "2h15m",
            weighting: "30%",
            kind: "EXAMINATION",
            date: "2027-06-08",
            session: "AM",
            timetableStatus: "OK",
          },
          {
            code: "22",
            title: "Practical Test 22",
            duration: "2h15m",
            weighting: "30%",
            kind: "EXAMINATION",
            date: "2027-06-10",
            session: "PM",
            timetableStatus: "OK",
          },
        ],
      },
      {
        syllabusCode: "9609",
        syllabusTitle: "Business",
        components: [
          {
            code: "13",
            title: "Business Concepts 1 Paper 13",
            duration: "1h15m",
            weighting: null,
            kind: "EXAMINATION",
            date: "2027-05-06",
            session: "AM",
            timetableStatus: "OK",
          },
        ],
      },
    ]);

    expect(variants).toHaveLength(1);
    expect(variants[0]?.syllabusCode).toBe("0417");
    expect(variants[0]?.variants.map((row) => row.code)).toEqual(["21", "22"]);
  });

  it("counts unique missing examination components", () => {
    expect(
      countMissingCieExaminationComponents([
        {
          syllabusCode: "0417",
          components: [
            {
              code: "31",
              title: "Practical Test 31",
              duration: "2h15m",
              weighting: null,
              kind: "EXAMINATION",
              date: null,
              session: null,
              timetableStatus: "MISSING",
            },
          ],
        },
        {
          syllabusCode: "0417",
          components: [
            {
              code: "31",
              title: "Practical Test 31",
              duration: "2h15m",
              weighting: null,
              kind: "EXAMINATION",
              date: null,
              session: null,
              timetableStatus: "MISSING",
            },
          ],
        },
      ]),
    ).toBe(1);
  });
});
