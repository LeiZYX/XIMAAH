import { describe, expect, it } from "vitest";
import { buildCieEntriesCsv, type CieEntriesPreview } from "@/lib/cie/entries";

describe("CIE entries export", () => {
  it("adds previous centre and candidate numbers and leaves them empty without carry forward", () => {
    const preview: CieEntriesPreview = {
      registrationWindowId: "win",
      title: "CIE",
      examBoardCode: "CIE",
      centreNumber: "CN1",
      candidateCount: 1,
      entryCount: 2,
      blockingIssueCount: 0,
      canMarkSubmitted: true,
      latestBaselineVersion: null,
      candidates: [
        {
          candidateId: "c1",
          englishName: "Alex Example",
          candidateNumber: "0001",
          centreNumber: "CN1",
          issues: [],
          entries: [
            {
              syllabusCode: "SUBJ",
              optionCode: "LIN",
              previousCentreNumber: null,
              previousCandidateNumber: null,
            },
            {
              syllabusCode: "SUBJ2",
              optionCode: "STG",
              previousCentreNumber: "CN9",
              previousCandidateNumber: "0099",
            },
          ],
        },
      ],
    };

    const csv = buildCieEntriesCsv(preview);
    expect(csv.split("\n")[0]).toBe(
      "CentreNumber,CandidateNumber,CandidateName,SyllabusCode,OptionCode,PreviousCentreNumber,PreviousCandidateNumber",
    );
    expect(csv).toContain("CN1,0001,Alex Example,SUBJ,LIN,,");
    expect(csv).toContain("CN1,0001,Alex Example,SUBJ2,STG,CN9,0099");
  });
});
