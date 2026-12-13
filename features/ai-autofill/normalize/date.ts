import { ambiguous, invalid, missing, ok } from "./outcome";
import type { FieldOutcome } from "./outcome";

const MS_PER_DAY = 86_400_000;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Longest payment term accepted from the text ("Net 365"). */
export const MAX_RELATIVE_DAYS = 365;

/**
 * The due date as the text states it: a concrete date, or a term in days
 * that the client turns into a date from the issue date or the user's local
 * "today" (the server never needs "today").
 */
export type DueDate =
    | { kind: "date"; iso: string }
    | { kind: "relative"; days: number; phrase: string | null };

/** What the model returns for the due date; every part may be absent. */
export interface DueDateInput {
    iso: string | null;
    relativeDays: number | null;
    phrase: string | null;
}

const toUtcMidnight = (iso: string): number => Date.parse(`${iso}T00:00:00Z`);

const toIso = (time: number): string =>
    new Date(time).toISOString().slice(0, 10);

/** `YYYY-MM-DD` that names a real calendar day (no 2026-02-30). */
export const isRealIsoDate = (value: string): boolean => {
    if (!ISO_DATE.test(value)) return false;
    const time = toUtcMidnight(value);
    // NaN for an impossible month or day; a round trip catches 2026-02-30.
    return !Number.isNaN(time) && toIso(time) === value;
};

/**
 * Calendar arithmetic in UTC, so daylight saving never shifts the day.
 * Expects a real `YYYY-MM-DD` (see `isRealIsoDate`); throws a `RangeError`
 * for anything else.
 */
export const addDays = (iso: string, days: number): string =>
    toIso(toUtcMidnight(iso) + days * MS_PER_DAY);

const isValidTerm = (days: number): boolean =>
    Number.isInteger(days) && days >= 0 && days <= MAX_RELATIVE_DAYS;

/** The trimmed text, or null when it is absent or blank. */
const stated = (raw: string | null): string | null => {
    const value = raw?.trim() ?? "";
    return value === "" ? null : value;
};

export const normalizeIsoDate = (raw: string | null): FieldOutcome<string> => {
    const iso = stated(raw);
    if (iso === null) return missing;
    return isRealIsoDate(iso) ? ok(iso) : invalid("Not a real calendar date");
};

/**
 * Why an explicit due date contradicts the issue date: it comes earlier, or
 * the stated term from the issue date lands on another day. Null when they
 * agree or the issue date is unknown.
 */
const dueDateConflict = (
    iso: string,
    relativeDays: number | null,
    issueIso: string | null
): string | null => {
    if (issueIso === null) return null;
    if (iso < issueIso) return "The due date is before the issue date";
    if (relativeDays !== null && addDays(issueIso, relativeDays) !== iso) {
        return "The due date and the payment term disagree";
    }
    return null;
};

/**
 * An explicit date wins over a term; when the issue date is known, the date
 * must not come before it and must agree with the term, or the due date is
 * ambiguous.
 */
export const normalizeDueDate = (
    input: DueDateInput,
    issueIso: string | null
): FieldOutcome<DueDate> => {
    const iso = stated(input.iso);
    const { relativeDays, phrase } = input;
    if (relativeDays !== null && !isValidTerm(relativeDays)) {
        return invalid(`Payment term must be 0–${MAX_RELATIVE_DAYS} days`);
    }
    if (iso === null) {
        return relativeDays === null
            ? missing
            : ok({ kind: "relative", days: relativeDays, phrase });
    }
    if (!isRealIsoDate(iso)) return invalid("Not a real calendar date");
    const conflict = dueDateConflict(iso, relativeDays, issueIso);
    return conflict === null ? ok({ kind: "date", iso }) : ambiguous(conflict);
};
