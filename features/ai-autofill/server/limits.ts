import { MAX_TEXT_CHARS } from "../protocol";

/**
 * Input, rate and spend limits for the autofill endpoint. The text limit
 * itself, `MAX_TEXT_CHARS`, is in `protocol.ts`: the panel counts against it.
 */

/**
 * Worst case bytes per code point on the wire: a code point outside the BMP
 * that the client JSON-escapes as a surrogate pair (`😀`) is 12
 * bytes. Plain UTF-8 is at most 4, a `\u0001`-style escape 6.
 */
const MAX_WIRE_BYTES_PER_CHAR = 12;
const JSON_WRAPPER_BYTES = 1_024;
export const MAX_BODY_BYTES =
    MAX_TEXT_CHARS * MAX_WIRE_BYTES_PER_CHAR + JSON_WRAPPER_BYTES;

export const RATE_LIMIT_REQUESTS = 10;
export const RATE_LIMIT_WINDOW_MS = 60_000;

/**
 * Global model calls per UTC day across all callers on one instance. A
 * request takes one unit before its first call and one more before a
 * validation retry (see `createDefaultDeps`).
 */
export const DAILY_MODEL_CALL_CAP = 300;

/**
 * Shared time budget for the model call and its single retry. Kept below the
 * route's `maxDuration` (30 s) so the handler can still answer with 504.
 */
export const EXTRACTION_TIMEOUT_MS = 25_000;

const MS_PER_DAY = 86_400_000;

export const utcDayKey = (date: Date): string =>
    date.toISOString().slice(0, 10);

export const secondsUntilNextUtcDay = (date: Date): number => {
    // Double modulo keeps the remainder positive for dates before 1970.
    const msIntoDay = ((date.getTime() % MS_PER_DAY) + MS_PER_DAY) % MS_PER_DAY;
    return Math.ceil((MS_PER_DAY - msIntoDay) / 1000);
};

export interface DailyCap {
    /** Counts one request; false once today's cap is used up. */
    tryConsume: () => boolean;
}

/**
 * In-memory global daily counter. Resets on a new UTC day and, on
 * serverless hosting, on every cold start — a shared store (Redis/KV) is
 * needed for a hard guarantee in production.
 */
export const createDailyCap = (
    limit: number,
    now: () => Date = () => new Date()
): DailyCap => {
    let day = "";
    let count = 0;

    return {
        tryConsume: () => {
            const today = utcDayKey(now());
            if (today !== day) {
                day = today;
                count = 0;
            }
            if (count >= limit) return false;
            count += 1;
            return true;
        },
    };
};
