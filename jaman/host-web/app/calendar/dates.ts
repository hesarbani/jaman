import { nights, shift } from "../../../../Shared/stays";
const dayNumber = new Intl.DateTimeFormat("en-u-ca-persian", { day: "numeric", timeZone: "UTC" });
const monthName = new Intl.DateTimeFormat("fa-IR-u-ca-persian", {
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const num = (d: string) => Number(dayNumber.format(new Date(d)));
const first = (d: string) => shift(d, 1 - num(d));
const weekday = (d: string) => (new Date(d).getUTCDay() + 1) % 7;
const period = (from: string, to: string) =>
  Array.from({ length: nights(from, to) + 1 }, (_, i) => shift(from, i));
const weekdays = ["شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنجشنبه", "جمعه"];

export { monthName, num, first, weekday, period, weekdays };
export function horizon(today: string) {
  const until = new Date(today);
  until.setUTCFullYear(until.getUTCFullYear() + 2);
  if (until.getUTCMonth() !== new Date(today).getUTCMonth()) until.setUTCDate(0);
  return until.toISOString().slice(0, 10);
}
