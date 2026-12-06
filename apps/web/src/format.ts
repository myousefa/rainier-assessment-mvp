// Cell values as display text. Money amounts and percents arrive as exact decimal strings and are
// never parsed into floating-point numbers, so formatting can't change their digits: rounding is
// done on whole numbers with BigInt.
import type { CellValue, FieldType, Money } from "@app/shared";

/** Shown for a missing value. */
export const EMPTY = "—";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MILLION = 1_000_000n;

/** A cell as text. The table draws enum and boolean cells as tags and marks; this is their text. */
export function formatCell(value: CellValue | undefined, type: FieldType): string {
  if (value === null || value === undefined) return EMPTY;
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (typeof value === "object") return formatMoney(value);
  const text = String(value);
  switch (type) {
    case "percent":
      return `${text}%`;
    case "date":
      return formatDate(text);
    case "enum":
      return humanize(text);
    default:
      // Numbers are left ungrouped: most are years, such as a 2021 vintage.
      return text;
  }
}

/**
 * "EUR 475M". Amounts in one column can be in different currencies, so every amount shows its
 * own. The amount is compact (see formatAmount); formatMoneyExact gives every digit.
 */
export function formatMoney({ amount, currency }: Money): string {
  return `${currency} ${formatAmount(amount)}`;
}

/** "EUR 475,000,000.00": every digit, for hover text. */
export function formatMoneyExact({ amount, currency }: Money): string {
  return `${currency} ${groupDigits(amount)}`;
}

/**
 * A decimal amount, compact: millions to one decimal from a million up ("12345678" → "12.3M"),
 * whole units below ("950000.50" → "950,001").
 */
export function formatAmount(value: string): string {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(value);
  if (!match) return value;
  const [, sign = "", digits = "", decimals = ""] = match;
  const whole = BigInt(digits);

  if (whole < MILLION) {
    const rounded = decimals.charAt(0) >= "5" ? whole + 1n : whole;
    return (rounded > 0n ? sign : "") + groupDigits(rounded.toString());
  }
  // Tenths of a million, rounded half up. The decimals can be ignored: every halfway point is a
  // whole number, so they never change the result.
  const tenths = (whole + 50_000n) / 100_000n;
  const fraction = tenths % 10n;
  return `${sign}${groupDigits((tenths / 10n).toString())}${fraction === 0n ? "" : `.${fraction}`}M`;
}

/** "-4450000000.50" → "-4,450,000,000.50". Anything that isn't a plain decimal is returned as is. */
export function groupDigits(value: string): string {
  const match = /^(-?)(\d+)(\.\d+)?$/.exec(value);
  if (!match) return value;
  const [, sign = "", whole = "", fraction = ""] = match;
  return sign + whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",") + fraction;
}

/** "2026-09-30" → "30 Sep 2026". Anything else is returned as is. */
export function formatDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const month = MONTHS[Number(match?.[2]) - 1];
  if (!match || !month) return value;
  return `${Number(match[3])} ${month} ${match[1]}`;
}

/** "real_estate" → "Real estate": the label for an enum value the catalog doesn't list. */
export function humanize(value: string): string {
  const words = value.replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
