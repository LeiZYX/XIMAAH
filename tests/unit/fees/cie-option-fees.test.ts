import { describe, expect, it } from "vitest";
import {
  findMatchingCieOptionFeeRuleWithFallback,
  findMatchingFeeRuleWithFallback,
} from "@/lib/fees/match";
import {
  formatCieOptionComponentList,
  isCieOptionFeePriceConfigured,
  resolveConfiguredCieOptionFeeRule,
} from "@/lib/fees/cie-option-fees";
import type { FeeRuleRecord } from "@/lib/fees/types";

function optionRule(overrides: Partial<FeeRuleRecord> = {}): FeeRuleRecord {
  return {
    id: "opt-normal",
    registrationWindowId: "window-1",
    examBoardId: "board-cie",
    examSeriesId: "series-1",
    qualificationId: "qual-1",
    subjectId: "subject-1",
    paperId: null,
    examSessionId: null,
    cieSyllabusCode: "9709",
    cieOptionCode: "AY",
    entryType: "NORMAL",
    costCurrency: "GBP",
    costAmount: 80,
    exchangeRateToCny: null,
    markupType: "MANUAL",
    markupValue: null,
    salesCurrency: "GBP",
    salesAmount: 100,
    isActive: true,
    ...overrides,
  };
}

const optionCtx = {
  examBoardId: "board-cie",
  examSeriesId: "series-1",
  qualificationId: "qual-1",
  subjectId: "subject-1",
  cieSyllabusCode: "9709",
  cieOptionCode: "AY",
};

describe("CIE option fee matching", () => {
  it("matches one rule per syllabus option, not papers", () => {
    const rules = [
      optionRule({ id: "ay", cieOptionCode: "AY" }),
      optionRule({ id: "by", cieOptionCode: "BY", salesAmount: 120 }),
    ];
    const match = findMatchingCieOptionFeeRuleWithFallback(rules, {
      ...optionCtx,
      entryType: "NORMAL",
    });
    expect(match?.id).toBe("ay");
  });

  it("falls back from late to normal and high late to late then normal", () => {
    const rules = [optionRule({ id: "normal", entryType: "NORMAL" })];
    expect(
      findMatchingCieOptionFeeRuleWithFallback(rules, { ...optionCtx, entryType: "LATE" })?.id,
    ).toBe("normal");
    expect(
      findMatchingCieOptionFeeRuleWithFallback(rules, { ...optionCtx, entryType: "HIGH_LATE" })?.id,
    ).toBe("normal");
  });

  it("does not use CIE option rules when matching Edexcel/AQA papers", () => {
    const rules = [optionRule()];
    const match = findMatchingFeeRuleWithFallback(rules, {
      examBoardId: "board-cie",
      examSeriesId: "series-1",
      qualificationId: "qual-1",
      subjectId: "subject-1",
      paperId: "paper-1",
      examSessionId: "session-1",
      entryType: "NORMAL",
    });
    expect(match).toBeNull();
  });

  it("treats £0 sales as unconfigured and blocks billing", () => {
    const rules = [optionRule({ salesAmount: 0, costAmount: 0 })];
    expect(isCieOptionFeePriceConfigured(rules[0]!, [])).toBe(false);
    expect(
      resolveConfiguredCieOptionFeeRule({
        rules,
        examBoardId: "board-cie",
        examSeriesId: "series-1",
        qualificationId: "qual-1",
        subjectId: "subject-1",
        syllabusCode: "9709",
        optionCode: "AY",
        entryType: "NORMAL",
        exchangeRates: [],
      }),
    ).toBeNull();
  });

  it("does not fall back when the late rule exists at £0", () => {
    const rules = [
      optionRule({ id: "normal", entryType: "NORMAL", salesAmount: 100 }),
      optionRule({ id: "late", entryType: "LATE", salesAmount: 0, costAmount: 0 }),
    ];
    const resolved = resolveConfiguredCieOptionFeeRule({
      rules,
      examBoardId: "board-cie",
      examSeriesId: "series-1",
      qualificationId: "qual-1",
      subjectId: "subject-1",
      syllabusCode: "9709",
      optionCode: "AY",
      entryType: "LATE",
      exchangeRates: [],
    });
    expect(resolved).toBeNull();
  });

  it("marks carry-forward components on the option component list", () => {
    expect(
      formatCieOptionComponentList({
        componentCodes: ["12", "22", "03"],
        carryForwardComponentCodes: ["12"],
        otherComponentCodes: ["03"],
      }),
    ).toBe("12 (CF), 22, 03 (Other)");
  });
});
