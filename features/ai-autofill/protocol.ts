/**
 * Wire values that both the endpoint and its browser client read. Plain
 * constants and pure helpers only: no `server/` imports, so the client can
 * use this module.
 */

/**
 * Longest text the endpoint accepts, in code points. A cost / latency /
 * abuse guard, not a context-window limit: a client invoice email is
 * typically 0.5–4k characters, and 12k leaves room for a long thread with
 * quotes and signatures while rejecting pasted contracts or logs. The live
 * eval reports input length and tokens per fixture to revisit this number.
 */
export const MAX_TEXT_CHARS = 12_000;

/** Code points, so an emoji or a surrogate pair counts as one character. */
export const countChars = (text: string): number => Array.from(text).length;

/**
 * `code` of the global daily cap's `429` body. The per-caller rate limit
 * also answers `429`, without a `code`; the client tells them apart by this
 * value and never by the human-readable `error`.
 */
export const DAILY_CAP_CODE = "daily_cap";
