import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { COPY, STEP_LABELS } from "../copy";
import { AUTOFILL_FIELDS } from "../fields";
import type { AutofillField } from "../fields";
import { CHARGE_TYPE_PATHS, mapResult } from "../mapper";
import type { ItemsMode } from "../applyToForm";
import type { MapOptions, MappedAutofill } from "../mapper";
import { MAX_TEXT_CHARS } from "../protocol";
import type { AutofillResult, Charge, FieldIssue } from "../types";
import {
    issueGroups,
    itemsModeToApply,
    markedItemCount,
    markedRows,
    stepOfPath,
    summaryRows,
    textStatus,
    withReplaced,
} from "./panelModel";

const OPTIONS: MapOptions = {
    localToday: "2026-12-21",
    formInvoiceDate: undefined,
};

const RUNS = 50;

const TYPE_PATHS: readonly string[] = Object.values(CHARGE_TYPE_PATHS);

const result = (overrides: Partial<AutofillResult> = {}): AutofillResult => ({
    values: {},
    items: [],
    missingFields: [],
    ambiguousFields: [],
    invalidFields: [],
    ...overrides,
});

const charge = (amountType: Charge["amountType"]): Charge => ({
    amount: faker.number.float({ min: 0.5, max: 500, fractionDigits: 2 }),
    amountType,
});

const randomCharge = (): Charge =>
    charge(faker.helpers.arrayElement(["amount", "percentage"]));

const randomResult = (): AutofillResult => {
    const maybe = <T>(value: T): T | undefined =>
        faker.datatype.boolean() ? value : undefined;
    return result({
        values: {
            "sender.name": maybe(faker.company.name()),
            "receiver.email": maybe(faker.internet.email()),
            "details.invoiceNumber": maybe(faker.string.alphanumeric(6)),
            "details.invoiceDate": maybe("2026-12-01"),
            "details.dueDate": maybe({
                kind: "relative",
                days: faker.number.int({ min: 1, max: 60 }),
                phrase: "Net 30",
            }),
            "details.currency": maybe("EUR"),
            "details.paymentTerms": maybe(faker.lorem.sentence()),
            "details.discountDetails.amount": maybe(randomCharge()),
            "details.taxDetails.amount": maybe(randomCharge()),
            "details.shippingDetails.cost": maybe(randomCharge()),
        },
    });
};

const issue = (path: string): FieldIssue => ({
    path,
    reason: faker.lorem.sentence(),
});

describe("stepOfPath", () => {
    it.each<[number, AutofillField[]]>([
        [0, ["sender.name", "sender.zipCode", "receiver.email"]],
        [
            1,
            [
                "details.invoiceNumber",
                "details.invoiceDate",
                "details.dueDate",
                "details.currency",
            ],
        ],
        [
            4,
            [
                "details.paymentTerms",
                "details.discountDetails.amount",
                "details.taxDetails.amount",
                "details.shippingDetails.cost",
            ],
        ],
    ])("puts these fields on step %d", (step, fields) => {
        // Arrange & Act
        const steps = fields.map(stepOfPath);

        // Assert
        expect(steps).toEqual(fields.map(() => step));
    });

    it("finds a step for every autofill field", () => {
        // Arrange & Act
        const steps = AUTOFILL_FIELDS.map(stepOfPath);

        // Assert
        steps.forEach((step) => expect(step).toBeTypeOf("number"));
    });

    it("puts a form row's parts on the line-items step", () => {
        // Arrange
        const index = faker.number.int({ min: 0, max: 30 });

        // Act
        const step = stepOfPath(`details.items[${index}].quantity`);

        // Assert
        expect(step).toBe(2);
    });

    it("matches whole path segments only", () => {
        // Arrange
        const paths = ["senderX.name", "details.itemsX", "items[0].name"];

        // Act
        const steps = paths.map(stepOfPath);

        // Assert
        expect(steps).toEqual([undefined, undefined, undefined]);
    });
});

describe("summaryRows", () => {
    it("has one row per filled field, in order, and none for charge types", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const mapped = mapResult(randomResult(), OPTIONS);
            const expected = mapped.entries
                .map(({ path }) => path)
                .filter((path) => !TYPE_PATHS.includes(path));

            // Act
            const rows = summaryRows(mapped);

            // Assert
            expect(rows.map(({ path }) => path)).toEqual(expected);
        }
    });

    it("labels each row and names its wizard step", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const mapped = mapResult(randomResult(), OPTIONS);

            // Act
            const rows = summaryRows(mapped);

            // Assert
            rows.forEach((row) => {
                expect(row.label).toBe(COPY.fieldLabel(row.path));
                expect(row.step).toBe(stepOfPath(row.path));
                expect(row.stepLabel).toBe(STEP_LABELS[row.step ?? -1]);
            });
        }
    });

    it("shows a percentage charge with % and an amount without", () => {
        // Arrange
        const tax = charge("percentage");
        const shipping = charge("amount");
        const mapped = mapResult(
            result({
                values: {
                    "details.taxDetails.amount": tax,
                    "details.shippingDetails.cost": shipping,
                },
            }),
            OPTIONS
        );

        // Act
        const values = summaryRows(mapped).map(({ value }) => value);

        // Assert
        expect(values).toEqual([`${tax.amount}%`, `${shipping.amount}`]);
    });

    it("shows dates as the local day and keeps the due date's note", () => {
        // Arrange
        const mapped = mapResult(
            result({
                values: {
                    "details.invoiceDate": "2026-12-01",
                    "details.dueDate": {
                        kind: "relative",
                        days: 30,
                        phrase: "Net 30",
                    },
                },
            }),
            OPTIONS
        );

        // Act
        const rows = summaryRows(mapped);

        // Assert
        expect(rows.map(({ value }) => value)).toEqual([
            "2026-12-01",
            "2026-12-31",
        ]);
        expect(rows[0].note).toBeUndefined();
        expect(rows[1].note).toBe(mapped.notes["details.dueDate"]);
    });

    it("shows a date as its local day, not the UTC one", () => {
        // Arrange: 23:30 in São Paulo is already the next day in UTC.
        const lateEvening = new Date(2026, 11, 1, 23, 30);
        const mapped: MappedAutofill = {
            entries: [{ path: "details.invoiceDate", value: lateEvening }],
            items: [],
            notes: {},
        };

        // Act
        const [row] = summaryRows(mapped);

        // Assert
        expect(row.value).toBe("2026-12-01");
    });

    it("is empty for an answer that fills nothing", () => {
        // Arrange
        const mapped = mapResult(result(), OPTIONS);

        // Act
        const rows = summaryRows(mapped);

        // Assert
        expect(rows).toEqual([]);
    });
});

describe("withReplaced", () => {
    const TAX = "details.taxDetails.amount";

    /** The `replaces` of the only row, given the form's current values. */
    const replacedBy = (
        values: AutofillResult["values"],
        current: Record<string, unknown>
    ): string | undefined => {
        const rows = summaryRows(mapResult(result({ values }), OPTIONS));
        return withReplaced(rows, (path) => current[path])[0].replaces;
    };

    it("names the user's value that would be overwritten", () => {
        // Arrange
        const [mine, ai] = faker.helpers.uniqueArray(faker.company.name, 2);

        // Act
        const replaces = replacedBy(
            { "sender.name": ai },
            { "sender.name": mine }
        );

        // Assert
        expect(replaces).toBe(mine);
    });

    it.each([undefined, null, "", "   "])(
        "says nothing when the field is empty (%j)",
        (empty) => {
            // Arrange & Act
            const replaces = replacedBy(
                { "sender.name": faker.company.name() },
                { "sender.name": empty }
            );

            // Assert
            expect(replaces).toBeUndefined();
        }
    );

    it("says nothing when the form already holds the same values", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const mapped = mapResult(randomResult(), OPTIONS);
            const current = new Map<string, unknown>(
                mapped.entries.map(({ path, value }) => [path, value])
            );
            const rows = summaryRows(mapped);

            // Act
            const checked = withReplaced(rows, (path) => current.get(path));

            // Assert
            expect(checked).toEqual(rows);
        }
    });

    it("compares dates by their local day", () => {
        // Arrange
        const values = { "details.invoiceDate": "2026-12-01" };
        const at = (day: number) => ({
            "details.invoiceDate": new Date(2026, 11, day, 23, 30),
        });

        // Act
        const [same, other, broken] = [
            at(1),
            at(5),
            { "details.invoiceDate": new Date(Number.NaN) },
        ].map((current) => replacedBy(values, current));

        // Assert
        expect(same).toBeUndefined();
        expect(other).toBe("2026-12-05");
        expect(broken).toBeUndefined();
    });

    it.each<[string, unknown, string, string | undefined]>([
        ["Invoify's default 0", 0, "amount", undefined],
        ["a cleared input", "", "amount", undefined],
        ["the same charge, typed", "10", "percentage", undefined],
        ["the same number of another type", 10, "amount", "10"],
        ["another percentage", "7.5", "percentage", "7.5%"],
    ])("compares a charge with %s", (_label, amount, amountType, expected) => {
        // Arrange & Act
        const replaces = replacedBy(
            { [TAX]: { amount: 10, amountType: "percentage" } },
            { [TAX]: amount, [CHARGE_TYPE_PATHS[TAX]]: amountType }
        );

        // Assert
        expect(replaces).toBe(expected);
    });
});

describe("issueGroups", () => {
    it("labels each issue and keeps the server's reason", () => {
        // Arrange
        const missing = faker.helpers.arrayElements(AUTOFILL_FIELDS, 3);
        const ambiguous = [issue("details.taxDetails.amount")];
        const invalid = [issue("items[1].unitPrice"), issue("sender.email")];

        // Act
        const groups = issueGroups(
            result({
                missingFields: missing,
                ambiguousFields: ambiguous,
                invalidFields: invalid,
            })
        );

        // Assert
        expect(groups).toEqual({
            missing: missing.map((path) => ({
                path,
                label: COPY.fieldLabel(path),
            })),
            ambiguous: ambiguous.map(({ path, reason }) => ({
                path,
                label: COPY.fieldLabel(path),
                reason,
            })),
            invalid: invalid.map(({ path, reason }) => ({
                path,
                label: COPY.fieldLabel(path),
                reason,
            })),
        });
    });
});

describe("textStatus", () => {
    it.each(["", "   ", "\n\t "])("cannot submit blank text %j", (text) => {
        // Arrange & Act
        const status = textStatus(text);

        // Assert
        expect(status).toMatchObject({ empty: true, canSubmit: false });
    });

    it("accepts the limit and refuses one character more", () => {
        // Arrange
        const atLimit = "😀".repeat(MAX_TEXT_CHARS);

        // Act
        const ok = textStatus(atLimit);
        const over = textStatus(`${atLimit}a`);

        // Assert
        expect(ok).toEqual({
            chars: MAX_TEXT_CHARS,
            max: MAX_TEXT_CHARS,
            empty: false,
            overLimit: false,
            canSubmit: true,
        });
        expect(over).toMatchObject({ overLimit: true, canSubmit: false });
    });
});

describe("markedRows", () => {
    it("keeps the rows whose path is still marked, in row order", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const rows = summaryRows(mapResult(randomResult(), OPTIONS));
            const kept = faker.helpers
                .arrayElements(rows)
                .map(({ path }) => path);
            const paths = faker.helpers.shuffle([
                ...kept,
                "details.items[0].name",
            ]);

            // Act
            const marked = markedRows(rows, paths);

            // Assert
            expect(marked).toEqual(
                rows.filter(({ path }) => kept.includes(path))
            );
        }
    });
});

describe("markedItemCount", () => {
    it("counts each marked row once, whatever parts are marked", () => {
        // Arrange
        const paths = [
            "details.items[2].name",
            "details.items[2].quantity",
            "details.items[10].unitPrice",
            "sender.name",
            "items[3].name",
        ];

        // Act
        const count = markedItemCount(paths);

        // Assert
        expect(count).toBe(2);
    });

    it("is 0 without marked rows", () => {
        // Arrange & Act
        const counts = [markedItemCount([]), markedItemCount(["sender.city"])];

        // Assert
        expect(counts).toEqual([0, 0]);
    });
});

describe("itemsModeToApply", () => {
    const MODES: readonly ItemsMode[] = ["replace", "append"];

    it("waits for the user while the form has real rows and nothing is chosen", () => {
        // Arrange
        const askItemsMode = true;

        // Act
        const mode = itemsModeToApply(askItemsMode, null);

        // Assert
        expect(mode).toBeNull();
    });

    it("uses exactly the user's choice when one is needed", () => {
        // Arrange & Act
        const modes = MODES.map((chosen) => itemsModeToApply(true, chosen));

        // Assert
        expect(modes).toEqual(MODES);
    });

    it("never waits when the form has no real rows", () => {
        // Arrange
        const choices: readonly (ItemsMode | null)[] = [null, ...MODES];

        // Act
        const modes = choices.map((chosen) => itemsModeToApply(false, chosen));

        // Assert
        modes.forEach((mode) => expect(mode).not.toBeNull());
    });
});
