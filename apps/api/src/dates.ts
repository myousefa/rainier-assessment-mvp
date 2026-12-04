// ISO dates ("2026-03-31") as the API reads and writes them. They stay plain text: as a JS
// Date, a date would shift with the server's time zone.

export const MONTH_NAMES = [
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

/** The day before an ISO date: the last day of a half-open span that ends on it. */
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
