import { readFileSync } from "node:fs";

import { z } from "zod";

import { AUTOFILL_FIELDS } from "../fields";
import type { AutofillField } from "../fields";
import { wireSchema } from "../wireSchema";
import type { WireExtraction } from "../wireSchema";

/** Sample texts in `fixtures/`, each with a hand-written expected result. */
export const FIXTURE_NAMES = [
    "eu-format",
    "us-format",
    "partial-details",
    "ambiguous-tax",
    "ambiguous-number",
] as const;

export type FixtureName = (typeof FIXTURE_NAMES)[number];

const chargeSchema = z
    .object({
        amount: z.number(),
        amountType: z.enum(["amount", "percentage"]),
    })
    .strict();

const dueDateSchema = z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("date"), iso: z.string() }).strict(),
    z
        .object({
            kind: z.literal("relative"),
            days: z.number(),
            phrase: z.string().nullable(),
        })
        .strict(),
]);

const valueSchema = z.union([z.string(), chargeSchema, dueDateSchema]);

const itemSchema = z
    .object({
        name: z.string(),
        description: z.string(),
        quantity: z.number(),
        unitPrice: z.number(),
    })
    .strict();

const KNOWN_FIELDS: ReadonlySet<unknown> = new Set(AUTOFILL_FIELDS);
const fieldSchema = z.custom<AutofillField>((path) => KNOWN_FIELDS.has(path));
const statusSchema = z.enum(["missing", "ambiguous", "invalid"]);

const expectedSchema = z
    .object({
        /** The right value of each field the text states. */
        values: z.record(fieldSchema, valueSchema),
        /** Other wordings that are just as right (a longer terms phrase). */
        alternatives: z.record(fieldSchema, z.array(valueSchema)).default({}),
        /**
         * Paths that must stay empty for another reason than "not stated",
         * with the statuses that count as right. Item parts use the
         * `items[i].<part>` form. A field in neither `values` nor here is
         * simply not in the text: `missing`.
         */
        notFilled: z.record(z.string(), z.array(statusSchema)).default({}),
        /** Only the items every part of which can be filled. */
        items: z.array(itemSchema),
    })
    .strict();

export type ExpectedResult = z.infer<typeof expectedSchema>;
export type ExpectedValue = z.infer<typeof valueSchema>;
export type NotFilledStatus = z.infer<typeof statusSchema>;

export interface Fixture {
    name: FixtureName;
    text: string;
    expected: ExpectedResult;
}

const readFixture = (path: string): string =>
    readFileSync(new URL(`../fixtures/${path}`, import.meta.url), "utf8");

/** Throws when the expected file does not have the documented shape. */
export const loadFixture = (name: FixtureName): Fixture => ({
    name,
    text: readFixture(`${name}.txt`),
    expected: expectedSchema.parse(
        JSON.parse(readFixture(`expected/${name}.json`))
    ),
});

/**
 * The model's raw answer to a fixture, saved unedited by a live eval with
 * `AI_AUTOFILL_EVAL_RECORD=true`.
 */
export const loadResponse = (name: FixtureName): WireExtraction =>
    wireSchema.parse(JSON.parse(readFixture(`responses/${name}.json`)));
