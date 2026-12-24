/**
 * Every client-side string of the autofill module, in English.
 *
 * The module is deliberately not localized (see the feature README); a host
 * integration would replace this file with its own `next-intl` messages.
 * Plain strings and pure functions only: no React and no `server/` imports,
 * so both the mapper and the panel can use it. Server-side `FieldIssue`
 * reasons are not here: they are part of the endpoint's answer.
 */

import { PARTY_FIELDS } from "./fields";
import type { AutofillField } from "./fields";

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

/** Invoify's own English labels, so the panel names fields as the form does. */
const PARTY_LABELS = {
    name: "Name",
    email: "Email",
    phone: "Phone",
    address: "Address",
    city: "City",
    zipCode: "Zip",
    country: "Country",
} as const satisfies Record<(typeof PARTY_FIELDS)[number], string>;

const partyLabels = (
    party: "sender" | "receiver",
    heading: string
): [string, string][] =>
    PARTY_FIELDS.map((field) => [
        `${party}.${field}`,
        `${heading}: ${PARTY_LABELS[field]}`,
    ]);

export const FIELD_LABELS = Object.fromEntries([
    ...partyLabels("sender", "Bill From"),
    ...partyLabels("receiver", "Bill To"),
    ["details.invoiceNumber", "Invoice Number"],
    ["details.invoiceDate", "Issue Date"],
    ["details.dueDate", "Due Date"],
    ["details.currency", "Currency"],
    ["details.paymentTerms", "Payment Terms"],
    ["details.discountDetails.amount", "Discount"],
    ["details.taxDetails.amount", "Tax"],
    ["details.shippingDetails.cost", "Shipping"],
]) as Readonly<Record<AutofillField, string>>;

/** Invoify's wizard step labels, by step index. */
export const STEP_LABELS = [
    "From & To",
    "Invoice Details",
    "Line Items",
    "Payment Info",
    "Summary",
] as const;

const ITEM_PART_LABELS: Readonly<Record<string, string>> = {
    name: "Name",
    description: "Description",
    quantity: "Quantity",
    unitPrice: "Rate",
};

/** `items[i].<part>` (source index) or `details.items[i].<part>` (form). */
const ITEM_PATH = /^(?:details\.)?items\[(\d+)\]\.(\w+)$/;

const isAutofillField = (path: string): path is AutofillField =>
    Object.hasOwn(FIELD_LABELS, path);

/**
 * A field's label for the panel: "Bill To: Email", "Item 2: Rate". A path
 * the panel does not know is shown as is rather than dropped.
 */
const fieldLabel = (path: string): string => {
    if (isAutofillField(path)) return FIELD_LABELS[path];
    const item = ITEM_PATH.exec(path);
    if (item === null) return path;
    const [, index, part] = item;
    return `Item ${Number(index) + 1}: ${ITEM_PART_LABELS[part] ?? part}`;
};

export const COPY = {
    fieldLabel,
    /** `safeApplyAutofill` failed: nothing was written. */
    applyFailed: "The answer could not be applied. Nothing was changed.",
    /** Shown next to a due date the mapper computed from a relative term. */
    /** Note on a stated due date earlier than the form's invoice date. */
    dueBeforeFormInvoiceDate:
        "Earlier than the invoice date in the form: check both dates",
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

const count = (n: number, one: string, many: string): string =>
    `${n} ${n === 1 ? one : many}`;

const formatCount = (n: number): string => n.toLocaleString("en-US");

/** The panel's static text and its small formatted strings. */
export const PANEL_COPY = {
    title: "Autofill from text",
    textLabel: "Client email or message",
    placeholder: "Paste the client's email or message here",
    privacy:
        "Text is sent to Anthropic to extract invoice fields. This app does not save or log it.",
    counter: (chars: number, max: number): string =>
        `${formatCount(chars)} / ${formatCount(max)}`,
    tooLong: (max: number): string =>
        `The text is too long. Shorten it to ${formatCount(max)} characters or fewer.`,
    extract: "Extract fields",
    processing: "Processing...",
    cancel: "Cancel",
    willFill: "Will be filled",
    replaces: (value: string): string => `Replaces "${value}"`,
    nothingToFill: "Nothing in this text can fill the form.",
    lineItems: (n: number): string => count(n, "line item", "line items"),
    itemsQuestion:
        "The form already has line items. What should happen to them?",
    replaceRows: "Replace current rows",
    appendRows: "Append rows",
    chooseItemsMode: "Choose Replace or Append to apply.",
    apply: "Apply to form",
    discard: "Discard",
    notFound: "Not found in text",
    ambiguous: "Ambiguous: check manually",
    invalid: "Invalid: not filled",
    filledByAi: "Filled by AI",
    onStep: (stepLabel: string): string => `On ${stepLabel}`,
    allEdited: "You have changed every field the AI filled.",
    another: "Autofill another text",
    retry: "Try again",
    filledCount: (n: number): string =>
        `${count(n, "field", "fields")} filled by AI`,
} as const;
