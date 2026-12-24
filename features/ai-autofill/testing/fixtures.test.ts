import { describe, expect, it } from "vitest";

import { InvoiceSchema } from "@/lib/schemas";

import { AUTOFILL_FIELDS, PARTY_FIELDS } from "../fields";
import { normalizeCurrency } from "../normalize/currency";
import { isRealIsoDate } from "../normalize/date";
import { MAX_TEXT_CHARS, countChars } from "../protocol";
import { FIXTURE_NAMES, loadFixture } from "./fixtures";
import type { ExpectedResult, ExpectedValue } from "./fixtures";

/** Written in another form in the text ("€", "15 December 2026"). */
const CONVERTED_FIELDS: ReadonlySet<string> = new Set([
    "details.currency",
    "details.invoiceDate",
]);

const phraseOf = (value: ExpectedValue): string[] => {
    if (typeof value === "string") return [value];
    return "phrase" in value && value.phrase !== null ? [value.phrase] : [];
};

/** Every string the text must contain word for word. */
const quotedStrings = (expected: ExpectedResult): string[] => [
    ...Object.entries(expected.values)
        .filter(([path]) => !CONVERTED_FIELDS.has(path))
        .flatMap(([, value]) => phraseOf(value)),
    ...Object.values(expected.alternatives).flat().flatMap(phraseOf),
    ...expected.items.map(({ name }) => name),
];

const isoDates = ({ values }: ExpectedResult): string[] => {
    const issue = values["details.invoiceDate"];
    const due = values["details.dueDate"];
    return [
        ...(typeof issue === "string" ? [issue] : []),
        ...(typeof due === "object" && "iso" in due ? [due.iso] : []),
    ];
};

/** The party values Invoify's own form would reject. */
const rejectedPartyFields = ({ values }: ExpectedResult): string[] =>
    (["sender", "receiver"] as const).flatMap((role) =>
        PARTY_FIELDS.filter((field) => {
            const value = values[`${role}.${field}`];
            const validator = InvoiceSchema.shape[role].shape[field];
            return value !== undefined && !validator.safeParse(value).success;
        }).map((field) => `${role}.${field}`)
    );

describe.each(FIXTURE_NAMES)("fixture %s", (name) => {
    const { text, expected } = loadFixture(name);

    it("has a text the endpoint accepts", () => {
        const chars = countChars(text.trim());

        expect(chars).toBeGreaterThan(0);
        expect(chars).toBeLessThanOrEqual(MAX_TEXT_CHARS);
    });

    it("expects only strings the text really contains", () => {
        const haystack = text.toLowerCase();

        const absent = quotedStrings(expected).filter(
            (quote) => !haystack.includes(quote.toLowerCase())
        );

        expect(absent).toEqual([]);
    });

    it("expects only values Invoify's form accepts", () => {
        const currency = expected.values["details.currency"];
        const badDates = isoDates(expected).filter((d) => !isRealIsoDate(d));

        expect(rejectedPartyFields(expected)).toEqual([]);
        expect(badDates).toEqual([]);
        expect(
            typeof currency === "string"
                ? normalizeCurrency(currency).status
                : "missing"
        ).toBe(currency === undefined ? "missing" : "ok");
    });

    it("never expects a path to be both filled and left empty", () => {
        const both = Object.keys(expected.notFilled).filter(
            (path) => path in expected.values
        );

        expect(both).toEqual([]);
    });

    it("names only form fields or item parts as left empty", () => {
        const known: ReadonlySet<string> = new Set(AUTOFILL_FIELDS);

        const unknown = Object.keys(expected.notFilled).filter(
            (path) =>
                !known.has(path) &&
                !/^items\[\d+\]\.(name|quantity|unitPrice)$/.test(path)
        );

        expect(unknown).toEqual([]);
    });

    it("gives alternatives only for fields that have a value", () => {
        const orphans = Object.keys(expected.alternatives).filter(
            (path) => !(path in expected.values)
        );

        expect(orphans).toEqual([]);
    });
});
