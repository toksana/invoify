import { isRealIsoDate } from "./normalize/date";

const pad = (value: number, width: number): string =>
    String(value).padStart(width, "0");

/**
 * The calendar day of `date` in the user's time zone, as `YYYY-MM-DD`.
 * `toISOString()` would give the UTC day, a day off for part of the world.
 */
export const localIsoDate = (date: Date): string =>
    `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1, 2)}-${pad(date.getDate(), 2)}`;

/**
 * Local midnight of a `YYYY-MM-DD` day, as Invoify's date picker stores it.
 * `new Date("2026-12-01")` would be UTC midnight, which displays as the
 * previous day west of Greenwich. Throws a `RangeError` for anything that is
 * not a real calendar day.
 */
export const isoToLocalDate = (iso: string): Date => {
    if (!isRealIsoDate(iso)) throw new RangeError(`Not a real date: ${iso}`);
    const [year, month, day] = iso.split("-").map(Number);
    const date = new Date(year, month - 1, day);
    // `new Date(y, m, d)` maps years 0–99 to 1900–1999.
    date.setFullYear(year);
    return date;
};
