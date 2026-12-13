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

export const COPY = {
    /** Shown next to a due date the mapper computed from a relative term. */
    dueDateNote: ({ phrase, days, base }: DueDateNoteInput): string =>
        `Computed from "${phrase ?? dayCount(days)}": ` +
        `${COUNT_BASE_LABELS[base]} + ${dayCount(days)}`,
} as const;
