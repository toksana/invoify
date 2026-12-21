import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { COPY } from "./copy";
import { AUTOFILL_FIELDS } from "./fields";
import { localIsoDate } from "./localDate";
import { CHARGE_TYPE_PATHS, lineTotal, mapResult } from "./mapper";
import type { FormEntry, MapOptions } from "./mapper";
import { MAX_RELATIVE_DAYS, addDays } from "./normalize/date";
import { isStartOfLocalDay } from "./testing/localDay";
import type { AutofillItem, AutofillResult, Charge, DueDate } from "./types";

const randomIso = (): string =>
    faker.date
        .between({ from: "2000-01-01", to: "2040-12-31" })
        .toISOString()
        .slice(0, 10);

const charge = (): Charge => ({
    amount: faker.number.float({ min: 0, max: 1000, fractionDigits: 2 }),
    amountType: faker.helpers.arrayElement(["amount", "percentage"]),
});

const autofillItem = (): AutofillItem => ({
    name: faker.commerce.productName(),
    description: faker.helpers.arrayElement(["", faker.lorem.sentence()]),
    // Fractional quantities ("1.5 hours") are valid in Invoify.
    quantity: faker.helpers.arrayElement([
        faker.number.int({ min: 1, max: 50 }),
        faker.number.float({ min: 0.01, max: 50, fractionDigits: 2 }),
    ]),
    unitPrice: faker.number.float({ min: 0.01, max: 5000, fractionDigits: 2 }),
});

const result = (overrides: Partial<AutofillResult> = {}): AutofillResult => ({
    values: {},
    items: [],
    missingFields: [],
    ambiguousFields: [],
    invalidFields: [],
    ...overrides,
});

const relative = (days: number, phrase: string | null = null): DueDate => ({
    kind: "relative",
    days,
    phrase,
});

/** A result with a random subset of every kind of field filled. */
const randomResult = (): AutofillResult => {
    const maybe = <T>(value: T): T | undefined =>
        faker.datatype.boolean() ? value : undefined;
    return result({
        values: {
            "sender.name": maybe(faker.company.name()),
            "receiver.email": maybe(faker.internet.email()),
            "details.invoiceNumber": maybe(faker.string.alphanumeric(8)),
            "details.invoiceDate": maybe(randomIso()),
            "details.dueDate": maybe(
                relative(faker.number.int({ min: 0, max: MAX_RELATIVE_DAYS }))
            ),
            "details.currency": maybe("EUR"),
            "details.discountDetails.amount": maybe(charge()),
            "details.taxDetails.amount": maybe(charge()),
            "details.shippingDetails.cost": maybe(charge()),
        },
        items: faker.helpers.multiple(autofillItem, {
            count: { min: 0, max: 5 },
        }),
    });
};

const valueAt = (entries: FormEntry[], path: string) =>
    entries.find((entry) => entry.path === path)?.value;

const TODAY = "2026-12-13";
const RUNS = 100;

const OPTIONS: MapOptions = { localToday: TODAY, formInvoiceDate: undefined };

describe("mapResult", () => {
    it("writes nothing for an empty answer", () => {
        // Arrange & Act
        const mapped = mapResult(result(), OPTIONS);

        // Assert
        expect(mapped).toEqual({ entries: [], items: [], notes: {} });
    });

    it("writes each known form path at most once, in field order", () => {
        // Arrange
        const known = new Set<string>([
            ...AUTOFILL_FIELDS,
            ...Object.values(CHARGE_TYPE_PATHS),
        ]);
        const fieldIndex = (path: string) =>
            AUTOFILL_FIELDS.findIndex(
                (field) =>
                    field === path ||
                    CHARGE_TYPE_PATHS[
                        field as keyof typeof CHARGE_TYPE_PATHS
                    ] === path
            );
        const answers = faker.helpers.multiple(randomResult, { count: RUNS });

        answers.forEach((answer) => {
            // Act
            const { entries } = mapResult(answer, OPTIONS);

            // Assert
            const paths = entries.map(({ path }) => path);
            expect(new Set(paths).size).toBe(paths.length);
            paths.forEach((path) => expect(known.has(path)).toBe(true));
            const order = paths.map(fieldIndex);
            expect(order).toEqual([...order].sort((a, b) => a - b));
        });
    });

    it("writes a charge's type right before its amount", () => {
        // Arrange
        const answers = faker.helpers.multiple(randomResult, { count: RUNS });

        answers.forEach((answer) => {
            // Act
            const { entries } = mapResult(answer, OPTIONS);

            // Assert
            Object.entries(CHARGE_TYPE_PATHS).forEach(
                ([amountPath, typePath]) => {
                    const amountAt = entries.findIndex(
                        (e) => e.path === amountPath
                    );
                    const typeAt = entries.findIndex(
                        (e) => e.path === typePath
                    );
                    expect(typeAt === -1).toBe(amountAt === -1);
                    if (amountAt !== -1) expect(typeAt).toBe(amountAt - 1);
                }
            );
        });
    });

    it("copies a charge's amount and type", () => {
        // Arrange
        const tax = charge();
        const shipping = charge();

        // Act
        const { entries } = mapResult(
            result({
                values: {
                    "details.taxDetails.amount": tax,
                    "details.shippingDetails.cost": shipping,
                },
            }),
            OPTIONS
        );

        // Assert
        expect(entries).toEqual([
            { path: "details.taxDetails.amountType", value: tax.amountType },
            { path: "details.taxDetails.amount", value: tax.amount },
            {
                path: "details.shippingDetails.costType",
                value: shipping.amountType,
            },
            { path: "details.shippingDetails.cost", value: shipping.amount },
        ]);
    });

    it("copies text fields verbatim", () => {
        // Arrange
        const name = faker.company.name();
        const terms = faker.lorem.sentence();

        // Act
        const { entries } = mapResult(
            result({
                values: {
                    "sender.name": name,
                    "details.paymentTerms": terms,
                },
            }),
            OPTIONS
        );

        // Assert
        expect(entries).toEqual([
            { path: "sender.name", value: name },
            { path: "details.paymentTerms", value: terms },
        ]);
    });

    it("turns dates into local-midnight Dates of the same day", () => {
        // Arrange
        const invoiceIso = randomIso();
        const dueIso = randomIso();

        // Act
        const { entries, notes } = mapResult(
            result({
                values: {
                    "details.invoiceDate": invoiceIso,
                    "details.dueDate": { kind: "date", iso: dueIso },
                },
            }),
            OPTIONS
        );

        // Assert
        const invoice = valueAt(entries, "details.invoiceDate");
        const due = valueAt(entries, "details.dueDate");
        expect(invoice).toBeInstanceOf(Date);
        expect(localIsoDate(invoice as Date)).toBe(invoiceIso);
        expect(isStartOfLocalDay(invoice as Date)).toBe(true);
        expect(localIsoDate(due as Date)).toBe(dueIso);
        expect(isStartOfLocalDay(due as Date)).toBe(true);
        expect(notes).toEqual({});
    });

    it("applies a stated due date before the form's invoice date, with a note", () => {
        // Arrange
        const cases = faker.helpers.multiple(
            () => {
                const formInvoiceDate = randomIso();
                const daysBefore = faker.number.int({ min: 1, max: 365 });
                return {
                    formInvoiceDate,
                    dueIso: addDays(formInvoiceDate, -daysBefore),
                };
            },
            { count: RUNS }
        );

        cases.forEach(({ formInvoiceDate, dueIso }) => {
            // Act
            const { entries, notes } = mapResult(
                result({
                    values: {
                        "details.dueDate": { kind: "date", iso: dueIso },
                    },
                }),
                { localToday: TODAY, formInvoiceDate }
            );

            // Assert
            expect(
                localIsoDate(valueAt(entries, "details.dueDate") as Date)
            ).toBe(dueIso);
            expect(notes["details.dueDate"]).toBe(
                COPY.dueBeforeFormInvoiceDate
            );
        });
    });

    it("adds no note for a stated due date on or after the form's invoice date", () => {
        // Arrange
        const cases = faker.helpers.multiple(
            () => {
                const formInvoiceDate = randomIso();
                const daysAfter = faker.number.int({ min: 0, max: 365 });
                return {
                    formInvoiceDate,
                    dueIso: addDays(formInvoiceDate, daysAfter),
                };
            },
            { count: RUNS }
        );
        const sameDay = randomIso();
        cases.push({ formInvoiceDate: sameDay, dueIso: sameDay });

        cases.forEach(({ formInvoiceDate, dueIso }) => {
            // Act
            const { notes } = mapResult(
                result({
                    values: {
                        "details.dueDate": { kind: "date", iso: dueIso },
                    },
                }),
                { localToday: TODAY, formInvoiceDate }
            );

            // Assert
            expect(notes).toEqual({});
        });
    });

    it("leaves the form's invoice date out when the text has its own", () => {
        // Arrange: the server already checked the due date against the text's.
        const invoiceIso = randomIso();
        const dueIso = addDays(invoiceIso, 30);
        const formInvoiceDate = addDays(dueIso, 1);

        // Act
        const { notes } = mapResult(
            result({
                values: {
                    "details.invoiceDate": invoiceIso,
                    "details.dueDate": { kind: "date", iso: dueIso },
                },
            }),
            { localToday: TODAY, formInvoiceDate }
        );

        // Assert
        expect(notes).toEqual({});
    });

    it("counts a relative term from the text's invoice date, over the form's", () => {
        // Arrange
        const cases = faker.helpers.multiple(
            () => ({
                invoiceIso: randomIso(),
                formInvoiceDate: faker.helpers.arrayElement([
                    undefined,
                    randomIso(),
                ]),
                days: faker.number.int({ min: 2, max: MAX_RELATIVE_DAYS }),
            }),
            { count: RUNS }
        );

        cases.forEach(({ invoiceIso, formInvoiceDate, days }) => {
            // Act
            const { entries, notes } = mapResult(
                result({
                    values: {
                        "details.invoiceDate": invoiceIso,
                        "details.dueDate": relative(days, `Net ${days}`),
                    },
                }),
                { localToday: TODAY, formInvoiceDate }
            );

            // Assert
            const dueIso = localIsoDate(
                valueAt(entries, "details.dueDate") as Date
            );
            expect(dueIso).toBe(addDays(invoiceIso, days));
            expect(dueIso > invoiceIso).toBe(true);
            expect(notes["details.dueDate"]).toBe(
                COPY.dueDateNote({
                    phrase: `Net ${days}`,
                    days,
                    base: "textInvoiceDate",
                })
            );
        });
    });

    it("counts a relative term from the form's invoice date when the text has none", () => {
        // Arrange
        const formInvoiceDate = randomIso();
        const days = faker.number.int({ min: 2, max: MAX_RELATIVE_DAYS });

        // Act
        const { entries, notes } = mapResult(
            result({ values: { "details.dueDate": relative(days) } }),
            { localToday: TODAY, formInvoiceDate }
        );

        // Assert
        expect(localIsoDate(valueAt(entries, "details.dueDate") as Date)).toBe(
            addDays(formInvoiceDate, days)
        );
        expect(valueAt(entries, "details.invoiceDate")).toBeUndefined();
        expect(notes["details.dueDate"]).toBe(
            COPY.dueDateNote({ phrase: null, days, base: "formInvoiceDate" })
        );
    });

    it("counts a relative term from today when no invoice date is known", () => {
        // Arrange
        const days = faker.number.int({ min: 2, max: MAX_RELATIVE_DAYS });

        // Act
        const { entries, notes } = mapResult(
            result({ values: { "details.dueDate": relative(days) } }),
            OPTIONS
        );

        // Assert
        expect(localIsoDate(valueAt(entries, "details.dueDate") as Date)).toBe(
            addDays(TODAY, days)
        );
        expect(valueAt(entries, "details.invoiceDate")).toBeUndefined();
        expect(notes["details.dueDate"]).toBe(
            COPY.dueDateNote({ phrase: null, days, base: "today" })
        );
    });

    it.each([
        [
            "localToday",
            { localToday: "2026-02-30", formInvoiceDate: undefined },
        ],
        ["localToday", { localToday: "", formInvoiceDate: undefined }],
        [
            "formInvoiceDate",
            { localToday: TODAY, formInvoiceDate: "13.12.2026" },
        ],
    ])("rejects an unreal %s", (name, options) => {
        // Arrange
        const map = () => mapResult(result(), options);

        // Act & Assert
        expect(map).toThrow(RangeError);
        expect(map).toThrow(name);
    });

    it("maps items in order with their line totals", () => {
        // Arrange
        const items = faker.helpers.multiple(autofillItem, { count: 5 });

        // Act
        const mapped = mapResult(result({ items }), OPTIONS);

        // Assert
        expect(mapped.items).toEqual(
            items.map((item) => ({
                ...item,
                total: lineTotal(item.quantity, item.unitPrice),
            }))
        );
        expect(mapped.entries).toEqual([]);
    });
});

describe("lineTotal", () => {
    it("shows what Invoify's own line total shows, within half a cent", () => {
        // Arrange
        const items = faker.helpers.multiple(autofillItem, { count: 500 });

        items.forEach(({ quantity, unitPrice }) => {
            // Act
            const total = lineTotal(quantity, unitPrice);

            // Assert: Invoify displays `(rate * quantity).toFixed(2)`.
            expect(total.toFixed(2)).toBe((unitPrice * quantity).toFixed(2));
            expect(total).toBe(Number(total.toFixed(2)));
            expect(Math.abs(total - quantity * unitPrice)).toBeLessThanOrEqual(
                0.005 + 1e-9
            );
        });
    });

    it.each([
        [3, 19.99, 59.97],
        [3, 0.1, 0.3],
        [1, 0, 0],
        // Math.round(x * 100) / 100 would give 0.02; Invoify shows 0.01.
        [0.01, 1.5, 0.01],
    ])("%d × %d = %d", (quantity, unitPrice, expected) => {
        // Arrange & Act
        const total = lineTotal(quantity, unitPrice);

        // Assert
        expect(total).toBe(expected);
    });
});
