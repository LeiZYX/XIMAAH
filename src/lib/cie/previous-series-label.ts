const SERIES_MONTHS = ["March", "June", "November"] as const;

export type CieSeriesMonth = (typeof SERIES_MONTHS)[number];

export type CieGuideSeriesContext = {
  name?: string | null;
  year?: number | null;
};

function monthIndex(month: CieSeriesMonth): number {
  if (month === "March") return 3;
  if (month === "June") return 6;
  return 11;
}

export function cieSeriesMonthFromName(name: string | null | undefined): CieSeriesMonth | null {
  const text = name ?? "";
  if (/\bNovember\b/i.test(text)) return "November";
  if (/\bMarch\b/i.test(text)) return "March";
  if (/\bJune\b/i.test(text) || /\bMay\b/i.test(text)) return "June";
  return null;
}

export function previousCieSeriesYear(params: {
  currentYear: number;
  currentMonth: CieSeriesMonth;
  previousMonth: CieSeriesMonth;
}): number {
  return monthIndex(params.previousMonth) < monthIndex(params.currentMonth)
    ? params.currentYear
    : params.currentYear - 1;
}

export function formatCiePreviousSeriesLabel(
  previousMonth: string,
  context?: CieGuideSeriesContext | null,
): string {
  const month = SERIES_MONTHS.find((item) => item.toLowerCase() === previousMonth.trim().toLowerCase());
  if (!month) return previousMonth.trim();
  const year = context?.year;
  if (!year || !Number.isFinite(year)) return month;
  const currentMonth = cieSeriesMonthFromName(context?.name) ?? "June";
  return `${month} ${previousCieSeriesYear({
    currentYear: year,
    currentMonth,
    previousMonth: month,
  })}`;
}
