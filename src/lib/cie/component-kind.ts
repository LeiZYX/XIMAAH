import {
  normalizeComponentCode,
  parseJsonStringArray,
} from "@/lib/cie/option-match";

export type CieComponentKind = "EXAMINATION" | "CARRY_FORWARD" | "OTHER";

export function parseComponentCodeList(value: unknown): string[] {
  return parseJsonStringArray(value).map(normalizeComponentCode).filter(Boolean);
}

export function classifyOptionComponent(
  componentCode: string,
  option: {
    carryForwardComponentCodes?: unknown;
    otherComponentCodes?: unknown;
  },
): CieComponentKind {
  const code = normalizeComponentCode(componentCode);
  const carry = new Set(parseComponentCodeList(option.carryForwardComponentCodes));
  if (carry.has(code)) return "CARRY_FORWARD";
  const other = new Set(parseComponentCodeList(option.otherComponentCodes));
  if (other.has(code)) return "OTHER";
  return "EXAMINATION";
}

export function sittingComponentCodes(option: {
  componentCodes: string[];
  carryForwardComponentCodes?: unknown;
  otherComponentCodes?: unknown;
}): string[] {
  const carry = new Set(parseComponentCodeList(option.carryForwardComponentCodes));
  const other = new Set(parseComponentCodeList(option.otherComponentCodes));
  return option.componentCodes
    .map(normalizeComponentCode)
    .filter((code) => code && !carry.has(code) && !other.has(code));
}

export function optionRequiresCarryForward(option: {
  carryForwardComponentCodes?: unknown;
  carryForwardMinRecords?: number | null;
}): boolean {
  const codes = parseComponentCodeList(option.carryForwardComponentCodes);
  if (codes.length === 0) return false;
  return (option.carryForwardMinRecords ?? 0) > 0 || codes.length > 0;
}

export function carryForwardRecordLimits(option: {
  carryForwardComponentCodes?: unknown;
  carryForwardMinRecords?: number | null;
  carryForwardMaxRecords?: number | null;
}): { min: number; max: number } {
  const codes = parseComponentCodeList(option.carryForwardComponentCodes);
  if (codes.length === 0) return { min: 0, max: 0 };
  const min = Math.max(1, option.carryForwardMinRecords || 1);
  const max = Math.max(min, option.carryForwardMaxRecords || codes.length || 1);
  return { min, max };
}
