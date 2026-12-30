import { describe, expect, it } from "vitest";
import catalogue from "@/lib/cie/data/june-2027-china-options.json";
import { classifyCieOption } from "@/lib/cie/entry-classification";
import {
  componentList,
  parseOfficialCatalogueJson,
} from "@/lib/cie/official-catalogue-parse";

function syllabus(code: string) {
  const row = catalogue.syllabuses.find((item) => item.syllabusCode === code);
  if (!row) throw new Error(`Missing syllabus ${code}`);
  return row;
}

describe("June 2027 China official CIE catalogue", () => {
  it("parses as an official series catalogue", () => {
    const payload = parseOfficialCatalogueJson(catalogue);
    expect(payload.series).toBe("June 2027");
    expect(payload.sourceKind).toBe("OFFICIAL_SERIES");
    expect(payload.syllabuses.length).toBeGreaterThan(100);
  });

  it("stores the June 2027 9618 options and official titles", () => {
    const row = syllabus("9618");
    expect(row.options.map((option) => option.optionCode)).toEqual([
      "AZ",
      "BZ",
      "CU",
      "FU",
      "SZ",
    ]);
    expect(row.options.find((option) => option.optionCode === "AZ")?.componentCodes).toEqual([
      "13",
      "23",
      "33",
      "43",
    ]);
    expect(row.components["13"]?.title).toBe("Theory Fundamentals 13");
    expect(row.components["43"]?.title).toBe("Practical 43");
    expect(row.components["89"]?.title).toContain("Carried Forward");
    expect(row.components["98"]?.title).toBe("November AS Mark (12, 22) Carried Forward");
  });

  it("stores June 2027 IGCSE science and mathematics options", () => {
    expect(syllabus("0610").options.map((option) => option.optionCode)).toEqual([
      "BY",
      "CY",
      "FY",
      "GY",
    ]);
    expect(syllabus("0580").options.find((option) => option.optionCode === "AZ")?.componentCodes).toEqual([
      "13",
      "33",
    ]);
    expect(syllabus("0580").options.find((option) => option.optionCode === "BZ")?.componentCodes).toEqual([
      "23",
      "43",
    ]);
  });

  it("classifies 9618 from the official June 2027 titles", () => {
    const row = syllabus("9618");
    const components = componentList(row.components);
    const linear = classifyCieOption({
      componentCodes: row.options.find((option) => option.optionCode === "AZ")!.componentCodes,
      components,
    });
    const staged = classifyCieOption({
      componentCodes: row.options.find((option) => option.optionCode === "BZ")!.componentCodes,
      components,
    });
    const bestOfBoth = classifyCieOption({
      componentCodes: row.options.find((option) => option.optionCode === "FU")!.componentCodes,
      components,
    });
    const asOnly = classifyCieOption({
      componentCodes: row.options.find((option) => option.optionCode === "SZ")!.componentCodes,
      components,
      asLevelOnly: true,
    });
    expect(linear.route).toBe("LINEAR");
    expect(staged.route).toBe("STAGED");
    expect(bestOfBoth.route).toBe("BEST_OF_BOTH");
    expect(asOnly.route).toBe("AS_ONLY");
  });
});
