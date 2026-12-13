/**
 * Wire values that both the endpoint and its browser client read. Plain
 * constants only: no `server/` imports, so the client can use this module.
 */

/**
 * `code` of the global daily cap's `429` body. The per-caller rate limit
 * also answers `429`, without a `code`; the client tells them apart by this
 * value and never by the human-readable `error`.
 */
export const DAILY_CAP_CODE = "daily_cap";
