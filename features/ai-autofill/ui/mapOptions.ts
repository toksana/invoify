import { localIsoDate } from "../localDate";
import type { MapOptions } from "../mapper";
import { isRealIsoDate } from "../normalize/date";

/**
 * The form's invoice date as `YYYY-MM-DD`, or `undefined` when it is empty.
 * The date picker stores a `Date` (local midnight) and Invoify's default is
 * `""`; an invalid `Date` or any other value counts as empty.
 */
export const formInvoiceIso = (value: unknown): string | undefined => {
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? undefined : localIsoDate(value);
    }
    return typeof value === "string" && isRealIsoDate(value)
        ? value
        : undefined;
};

/** The mapper's options at the moment an answer arrives or is applied. */
export const mapOptionsAt = (
    now: Date,
    formInvoiceDate: unknown
): MapOptions => ({
    localToday: localIsoDate(now),
    formInvoiceDate: formInvoiceIso(formInvoiceDate),
});
