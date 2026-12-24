import type { ZodTypeAny } from "zod";

import { InvoiceSchema, ItemSchema } from "@/lib/schemas";

import { PARTY_FIELDS } from "./fields";
import type { AutofillField } from "./fields";
import { normalizeCurrency } from "./normalize/currency";
import { normalizeDueDate, normalizeIsoDate } from "./normalize/date";
import { documentDecimalHint, parseAmount } from "./normalize/number";
import type { DecimalSeparator } from "./normalize/number";
import { ambiguous, invalid, missing, ok } from "./normalize/outcome";
import type { FieldOutcome } from "./normalize/outcome";
import type {
    AutofillItem,
    AutofillResult,
    AutofillValues,
    Charge,
    FieldIssue,
} from "./types";
import { CONFLICT_KEYS } from "./wireSchema";
import type { ConflictKey, WireExtraction, WireItem } from "./wireSchema";

interface Entry<P extends string = string> {
    path: P;
    outcome: FieldOutcome<unknown>;
}

type FieldEntry = Entry<AutofillField>;

const NOT_FOUND = "Not found in text";
const CONFLICTING = "The text gives more than one value";
const MAX_PERCENT = 100;
/** "10%", "10 %", "10 percent" and "10 per cent" are percentages. */
const PERCENT = /%|\bper\s?cent\b/i;
/** "Website redesign — €1,200" bills one unit; Invoify needs a quantity. */
const DEFAULT_QUANTITY = 1;

/** Invoify's own validators, so an applied value always passes the form. */
const { sender, receiver, details } = InvoiceSchema.shape;

/**
 * How a minus sign is read: a discount written "-€50" still takes 50 off,
 * while a negative tax or shipping cost is an error.
 */
type NegativeCharge = "absolute" | "reject";

interface ChargeRule {
    validator: ZodTypeAny;
    negative: NegativeCharge;
}

const CHARGES = {
    discount: {
        validator: details.shape.discountDetails.unwrap().shape.amount,
        negative: "absolute",
    },
    tax: {
        validator: details.shape.taxDetails.unwrap().shape.amount,
        negative: "reject",
    },
    shipping: {
        validator: details.shape.shippingDetails.unwrap().shape.cost,
        negative: "reject",
    },
} satisfies Record<string, ChargeRule>;

const isBlank = (raw: string | null): raw is null =>
    raw === null || raw.trim() === "";

const firstMessage = (validator: ZodTypeAny, value: unknown): string | null => {
    const parsed = validator.safeParse(value);
    return parsed.success
        ? null
        : (parsed.error.issues[0]?.message ?? "Invalid value");
};

const checkText = (
    validator: ZodTypeAny,
    raw: string | null
): FieldOutcome<string> => {
    if (isBlank(raw)) return missing;
    const value = raw.trim();
    const problem = firstMessage(validator, value);
    return problem === null ? ok(value) : invalid(problem);
};

const checkNumber = (
    validator: ZodTypeAny,
    raw: string | null,
    hint: DecimalSeparator | null
): FieldOutcome<number> => {
    if (isBlank(raw)) return missing;
    const parsed = parseAmount(raw, hint);
    if (parsed.status !== "ok") return parsed;
    const problem = firstMessage(validator, parsed.value);
    return problem === null ? parsed : invalid(problem);
};

/** A percentage ("10%", "10 percent"), anything else an amount. */
const checkCharge = (
    { validator, negative }: ChargeRule,
    raw: string | null,
    hint: DecimalSeparator | null
): FieldOutcome<Charge> => {
    if (isBlank(raw)) return missing;
    const amountType = PERCENT.test(raw) ? "percentage" : "amount";
    const parsed = checkNumber(validator, raw, hint);
    if (parsed.status !== "ok") return parsed;
    if (parsed.value < 0 && negative === "reject") {
        return invalid("Must not be negative");
    }
    const amount = Math.abs(parsed.value);
    if (amountType === "percentage" && amount > MAX_PERCENT) {
        return invalid(`A percentage must be at most ${MAX_PERCENT}`);
    }
    return ok({ amount, amountType });
};

const partyEntries = (
    role: "sender" | "receiver",
    wire: WireExtraction["sender"]
): FieldEntry[] => {
    const shape = (role === "sender" ? sender : receiver).shape;
    return PARTY_FIELDS.map((key) => ({
        path: `${role}.${key}`,
        outcome: checkText(shape[key], wire[key]),
    }));
};

/** The form field behind each name the model can report as conflicting. */
const CONFLICT_PATHS: Readonly<Record<ConflictKey, AutofillField>> = {
    invoiceNumber: "details.invoiceNumber",
    issueDate: "details.invoiceDate",
    dueDate: "details.dueDate",
    currency: "details.currency",
    paymentTerms: "details.paymentTerms",
    discount: "details.discountDetails.amount",
    tax: "details.taxDetails.amount",
    shipping: "details.shippingDetails.cost",
};

/** Form fields the model found several values for; unknown names are ignored. */
const conflictingPaths = (
    names: readonly string[]
): ReadonlySet<AutofillField> => {
    const reported = new Set(names);
    return new Set(
        CONFLICT_KEYS.filter((key) => reported.has(key)).map(
            (key) => CONFLICT_PATHS[key]
        )
    );
};

/**
 * A conflicting field is ambiguous whatever else the answer says about it,
 * so a value the model picked anyway never reaches the form.
 */
const withConflicts = (
    entries: readonly FieldEntry[],
    conflicts: ReadonlySet<AutofillField>
): FieldEntry[] =>
    entries.map((entry) =>
        conflicts.has(entry.path)
            ? { path: entry.path, outcome: ambiguous(CONFLICTING) }
            : entry
    );

/** The issue date for the due-date checks; an unsettled one checks nothing. */
const settledIssueDate = (
    issueDate: FieldOutcome<string>,
    conflicts: ReadonlySet<AutofillField>
): string | null =>
    issueDate.status === "ok" && !conflicts.has(CONFLICT_PATHS.issueDate)
        ? issueDate.value
        : null;

/** One entry per `AUTOFILL_FIELDS` path, in the same order. */
const fieldEntries = (
    wire: WireExtraction,
    hint: DecimalSeparator | null,
    conflicts: ReadonlySet<AutofillField>
): FieldEntry[] => {
    const issueDate = normalizeIsoDate(wire.issueDate);
    const issueIso = settledIssueDate(issueDate, conflicts);
    return [
        ...partyEntries("sender", wire.sender),
        ...partyEntries("receiver", wire.receiver),
        {
            path: "details.invoiceNumber",
            outcome: checkText(details.shape.invoiceNumber, wire.invoiceNumber),
        },
        { path: "details.invoiceDate", outcome: issueDate },
        {
            path: "details.dueDate",
            outcome: normalizeDueDate(wire.dueDate, issueIso),
        },
        { path: "details.currency", outcome: normalizeCurrency(wire.currency) },
        {
            path: "details.paymentTerms",
            outcome: checkText(details.shape.paymentTerms, wire.paymentTerms),
        },
        {
            path: "details.discountDetails.amount",
            outcome: checkCharge(CHARGES.discount, wire.discount, hint),
        },
        {
            path: "details.taxDetails.amount",
            outcome: checkCharge(CHARGES.tax, wire.tax, hint),
        },
        {
            path: "details.shippingDetails.cost",
            outcome: checkCharge(CHARGES.shipping, wire.shipping, hint),
        },
    ];
};

const isBlankItem = (item: WireItem): boolean =>
    Object.values(item).every(isBlank);

/**
 * Where a bad part of a line item is reported: `items[i].<part>`, with i its
 * position in the text. Deliberately not a form path: the item never reaches
 * the form, so `details.items[i]` would highlight an unrelated row.
 */
const itemPath = (index: number, part: string): string =>
    `items[${index}].${part}`;

/** A missing required part makes the item unusable, so it is invalid. */
const required = <T>(outcome: FieldOutcome<T>): FieldOutcome<T> =>
    outcome.status === "missing" ? invalid(NOT_FOUND) : outcome;

/** The item when every part is valid, otherwise the parts that are not. */
const checkItem = (
    item: WireItem,
    index: number,
    hint: DecimalSeparator | null
): { item: AutofillItem | null; issues: Entry[] } => {
    const name = required(checkText(ItemSchema.shape.name, item.name));
    const quantity = isBlank(item.quantity)
        ? ok(DEFAULT_QUANTITY)
        : checkNumber(ItemSchema.shape.quantity, item.quantity, hint);
    const unitPrice = required(
        checkNumber(ItemSchema.shape.unitPrice, item.unitPrice, hint)
    );
    const parts = { name, quantity, unitPrice };
    const issues = Object.entries(parts)
        .filter(([, outcome]) => outcome.status !== "ok")
        .map(([key, outcome]) => ({
            path: itemPath(index, key),
            outcome,
        }));

    if (
        name.status !== "ok" ||
        quantity.status !== "ok" ||
        unitPrice.status !== "ok"
    ) {
        return { item: null, issues };
    }
    const description = item.description?.trim() ?? "";
    return {
        item: {
            name: name.value,
            description,
            quantity: quantity.value,
            unitPrice: unitPrice.value,
        },
        issues: [],
    };
};

const rawAmounts = (wire: WireExtraction): string[] =>
    [
        wire.discount,
        wire.tax,
        wire.shipping,
        ...wire.items.flatMap((item) => [item.quantity, item.unitPrice]),
    ].filter((raw): raw is string => raw !== null);

const issuesWithStatus = (
    entries: Entry[],
    status: "ambiguous" | "invalid"
): FieldIssue[] =>
    entries.flatMap(({ path, outcome }) =>
        outcome.status === status ? [{ path, reason: outcome.reason }] : []
    );

/**
 * Turns the model's permissive answer into the endpoint's contract. Every
 * field and every line item is checked on its own, so one bad value never
 * costs the others.
 */
export const toAutofillResult = (wire: WireExtraction): AutofillResult => {
    const hint = documentDecimalHint(rawAmounts(wire));
    const conflicts = conflictingPaths(wire.conflicting);
    const fields = withConflicts(
        fieldEntries(wire, hint, conflicts),
        conflicts
    );
    const checkedItems = wire.items
        .map((item, index) => ({ item, index }))
        .filter(({ item }) => !isBlankItem(item))
        .map(({ item, index }) => checkItem(item, index, hint));
    const reported = [...fields, ...checkedItems.flatMap((c) => c.issues)];

    return {
        // Each path carries the outcome type its key declares in
        // AutofillValues; Object.fromEntries cannot express that mapping.
        values: Object.fromEntries(
            fields.flatMap(({ path, outcome }) =>
                outcome.status === "ok" ? [[path, outcome.value]] : []
            )
        ) as AutofillValues,
        items: checkedItems.flatMap(({ item }) =>
            item === null ? [] : [item]
        ),
        missingFields: fields
            .filter(({ outcome }) => outcome.status === "missing")
            .map(({ path }) => path),
        ambiguousFields: issuesWithStatus(reported, "ambiguous"),
        invalidFields: issuesWithStatus(reported, "invalid"),
    };
};
