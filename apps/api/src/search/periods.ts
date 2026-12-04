// Calendar periods to exact dates (design.md §3). The model writes only what the sentence
// says ({"month": 3}); code picks the year and the boundaries, counting from the reference
// date. A period is half-open: from its first day up to, but not including, the day after.

import type { Period } from "@app/shared";

/** ISO dates, from <= d < to. */
export type Span = { from: string; to: string };

export type PeriodDates = Span & {
  /** The period as it was meant: "March 2026", "Q2 2025", "2022". */
  label: string;
  /** How the reference date chose the year, when the sentence didn't say it. */
  assumption?: string;
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const RELATIVE_NAMES = {
  this_month: "This month",
  last_month: "Last month",
  this_quarter: "This quarter",
  last_quarter: "Last quarter",
  this_year: "This year",
  last_year: "Last year",
} as const;

// Months are counted from year 0 (year * 12 + month index), so stepping across a year is
// plain arithmetic.
type Months = number;

export function periodDates(period: Period, referenceDate: string): PeriodDates {
  const now = monthsOf(referenceDate);
  if ("relative" in period) {
    const dates = relativeSpan(period.relative, now);
    const assumption = `${RELATIVE_NAMES[period.relative]} is ${dates.label}, counting from ${formatDate(referenceDate)}.`;
    return { ...dates, assumption };
  }

  const { year, quarter, month } = period;
  const [firstMonth, length] =
    month !== undefined ? [month - 1, 1] : quarter !== undefined ? [(quarter - 1) * 3, 3] : [0, 12];
  if (year !== undefined) return span(year * 12 + firstMonth, length);

  // No year: the latest such month or quarter that has begun by the reference date.
  const thisYear = Math.floor(now / 12);
  const start =
    thisYear * 12 + firstMonth <= now
      ? thisYear * 12 + firstMonth
      : (thisYear - 1) * 12 + firstMonth;
  const dates = span(start, length);
  const written = month !== undefined ? MONTH_NAMES[month - 1] : `Q${quarter}`;
  const assumption = `${written} is ${dates.label}, the latest one by ${formatDate(referenceDate)}.`;
  return { ...dates, assumption };
}

function relativeSpan(
  relative: keyof typeof RELATIVE_NAMES,
  now: Months,
): Span & { label: string } {
  const quarterStart = now - (now % 3);
  const yearStart = now - (now % 12);
  switch (relative) {
    case "this_month":
      return span(now, 1);
    case "last_month":
      return span(now - 1, 1);
    case "this_quarter":
      return span(quarterStart, 3);
    case "last_quarter":
      return span(quarterStart - 3, 3);
    case "this_year":
      return span(yearStart, 12);
    case "last_year":
      return span(yearStart - 12, 12);
  }
}

function span(start: Months, length: number): Span & { label: string } {
  const year = Math.floor(start / 12);
  const index = start % 12;
  const label =
    length === 12
      ? `${year}`
      : length === 3
        ? `Q${index / 3 + 1} ${year}`
        : `${MONTH_NAMES[index]} ${year}`;
  return { from: firstDayOf(start), to: firstDayOf(start + length), label };
}

function monthsOf(isoDate: string): Months {
  const [year = 0, month = 1] = isoDate.split("-").map(Number);
  return year * 12 + month - 1;
}

function firstDayOf(months: Months): string {
  const month = String((months % 12) + 1).padStart(2, "0");
  return `${Math.floor(months / 12)}-${month}-01`;
}

/** The day before an ISO date: a span's last day. */
export function dayBefore(isoDate: string): string {
  const date = new Date(`${isoDate}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

/** "2026-03-31" → "31 Mar 2026", the way the page writes dates. */
export function formatDate(isoDate: string): string {
  const [year, month = 1, day] = isoDate.split("-").map(Number);
  return `${day} ${MONTH_NAMES[month - 1]?.slice(0, 3)} ${year}`;
}
