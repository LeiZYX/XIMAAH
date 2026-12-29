import type { FeeEntryType } from "@/generated/prisma/enums";
import { calculateFeeAmounts } from "@/lib/fees/calculate";
import { findMatchingCieOptionFeeRuleWithFallback } from "@/lib/fees/match";
import { toNumber } from "@/lib/fees/money";
import type { ExchangeRateRecord, FeeRuleRecord } from "@/lib/fees/types";
import {
  classifyOptionComponent,
  parseComponentCodeList,
} from "@/lib/cie/component-kind";
import { parseJsonStringArray } from "@/lib/cie/option-match";

export function formatCieOptionComponentList(option: {
  componentCodes: unknown;
  carryForwardComponentCodes?: unknown;
  otherComponentCodes?: unknown;
}): string {
  const codes = parseJsonStringArray(option.componentCodes);
  return codes
    .map((code) => {
      const kind = classifyOptionComponent(code, option);
      if (kind === "CARRY_FORWARD") return `${code} (CF)`;
      if (kind === "OTHER") return `${code} (Other)`;
      return code;
    })
    .join(", ");
}

export function formatCieOptionSubjectLabel(params: {
  syllabusCode: string;
  subjectName?: string | null;
}): string {
  const syllabus = params.syllabusCode.trim().toUpperCase();
  const name = params.subjectName?.trim();
  if (name && name.toUpperCase() !== syllabus) return `${syllabus} ${name}`;
  return syllabus;
}

export function formatCieOptionFeeLineLabel(params: {
  syllabusCode: string;
  subjectName?: string | null;
  optionCode: string;
  componentList?: string | null;
  entryType?: FeeEntryType | string | null;
}): string {
  const parts = [
    formatCieOptionSubjectLabel({
      syllabusCode: params.syllabusCode,
      subjectName: params.subjectName,
    }),
    params.optionCode.trim().toUpperCase(),
    params.componentList?.trim() || null,
    params.entryType && params.entryType !== "NORMAL" ? String(params.entryType) : null,
  ].filter(Boolean);
  return parts.join(" · ");
}

export function isCieOptionStatementItem(item: {
  cieOptionCodeSnapshot?: string | null;
  cieSyllabusCodeSnapshot?: string | null;
}): boolean {
  return Boolean(item.cieOptionCodeSnapshot?.trim() || item.cieSyllabusCodeSnapshot?.trim());
}

export function cieOptionStatementItemLabel(item: {
  subjectSnapshot?: string | null;
  paperCodeSnapshot?: string | null;
  paperTitleSnapshot?: string | null;
  cieSyllabusCodeSnapshot?: string | null;
  cieOptionCodeSnapshot?: string | null;
  cieComponentListSnapshot?: string | null;
  entryTypeSnapshot?: FeeEntryType | string | null;
}): string {
  return formatCieOptionFeeLineLabel({
    syllabusCode: item.cieSyllabusCodeSnapshot ?? "",
    subjectName: item.subjectSnapshot,
    optionCode: item.cieOptionCodeSnapshot ?? item.paperCodeSnapshot ?? "",
    componentList: item.cieComponentListSnapshot ?? item.paperTitleSnapshot,
    entryType: item.entryTypeSnapshot,
  });
}

/** £0 / missing sales means the option stage is unconfigured and cannot bill. */
export function isCieOptionFeePriceConfigured(
  rule: FeeRuleRecord,
  exchangeRates: ExchangeRateRecord[],
): boolean {
  const amounts = calculateFeeAmounts(rule, exchangeRates);
  if (amounts.salesGbp > 0) return true;
  const salesAmount = rule.salesAmount == null ? null : toNumber(rule.salesAmount);
  return Boolean(salesAmount && salesAmount > 0);
}

export function resolveConfiguredCieOptionFeeRule(params: {
  rules: FeeRuleRecord[];
  examBoardId: string;
  examSeriesId: string;
  qualificationId: string;
  subjectId: string;
  syllabusCode: string;
  optionCode: string;
  entryType: FeeEntryType;
  exchangeRates: ExchangeRateRecord[];
}): FeeRuleRecord | null {
  const match = findMatchingCieOptionFeeRuleWithFallback(params.rules, {
    examBoardId: params.examBoardId,
    examSeriesId: params.examSeriesId,
    qualificationId: params.qualificationId,
    subjectId: params.subjectId,
    cieSyllabusCode: params.syllabusCode,
    cieOptionCode: params.optionCode,
    entryType: params.entryType,
  });
  if (!match) return null;
  if (!isCieOptionFeePriceConfigured(match, params.exchangeRates)) return null;
  return match;
}

export function parseCieOptionComponentCodes(value: unknown): string[] {
  return parseComponentCodeList(value);
}
