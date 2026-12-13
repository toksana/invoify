/**
 * Every client-side string of the autofill module, in English.
 *
 * The module is deliberately not localized (see the feature README); a host
 * integration would replace this file with its own `next-intl` messages.
 * Plain strings and pure functions only: no React and no `server/` imports,
 * so both the mapper and the panel can use it. Server-side `FieldIssue`
 * reasons are not here: they are part of the endpoint's answer.
 */

/** Which day a relative due term was counted from. */
export type CountBaseKind = "textInvoiceDate" | "formInvoiceDate" | "today";

const COUNT_BASE_LABELS = {
    textInvoiceDate: "the invoice date",
    formInvoiceDate: "the invoice date in the form",
    today: "today",
} as const satisfies Record<CountBaseKind, string>;

/** "1 day", "30 days". */
export const dayCount = (days: number): string =>
    `${days} ${days === 1 ? "day" : "days"}`;

export interface DueDateNoteInput {
    /** The term as written in the text ("Net 30"), or null. */
    phrase: string | null;
    days: number;
    base: CountBaseKind;
}

/** Why a call to the autofill endpoint gave no answer to apply. */
export type RequestErrorKind =
    | "disabled"
    | "bad_request"
    | "too_long"
    | "unavailable"
    | "rate_limited"
    | "daily_cap"
    | "timeout"
    | "failed"
    | "network"
    | "invalid_response"
    | "aborted";

/** "1 second", "30 seconds". */
const secondCount = (seconds: number): string =>
    `${seconds} ${seconds === 1 ? "second" : "seconds"}`;

const REQUEST_ERRORS = {
    disabled: "AI autofill is not available right now.",
    bad_request: "The text could not be sent. Paste it again and retry.",
    too_long: "The text is too long. Shorten it and try again.",
    unavailable: "Service is unavailable.",
    rate_limited: "Too many requests. Try again in a minute.",
    daily_cap: "Daily limit reached. Please try again later.",
    timeout: "The AI took too long to answer. Try again.",
    failed: "The AI could not read this text. Try again.",
    network: "No connection to the server. Check your network and retry.",
    invalid_response: "The server sent an unexpected answer. Try again.",
    aborted: "The request was cancelled.",
} as const satisfies Record<RequestErrorKind, string>;

export const COPY = {
    /** Shown next to a due date the mapper computed from a relative term. */
    dueDateNote: ({ phrase, days, base }: DueDateNoteInput): string =>
        `Computed from "${phrase ?? dayCount(days)}": ` +
        `${COUNT_BASE_LABELS[base]} + ${dayCount(days)}`,
    /**
     * What the panel says when a request fails. A rate limit names the wait
     * when the server sent `Retry-After`; server error strings are never shown.
     */
    requestError: (
        kind: RequestErrorKind,
        retryAfterSeconds?: number
    ): string =>
        kind === "rate_limited" && retryAfterSeconds !== undefined
            ? `Too many requests. Try again in ${secondCount(retryAfterSeconds)}.`
            : REQUEST_ERRORS[kind],
} as const;
