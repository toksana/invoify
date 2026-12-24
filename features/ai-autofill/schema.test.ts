import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { AUTOFILL_FIELDS } from "./fields";
import { toAutofillResult } from "./schema";
import { emptyParty, emptyWire, item, validParty } from "./testing/wireFactory";
import { CONFLICT_KEYS, wireSchema } from "./wireSchema";

describe("toAutofillResult", () => {
    it("reports every field as missing for an empty answer", () => {
        // Arrange & Act
        const result = toAutofillResult(emptyWire());

        // Assert
        expect(result).toEqual({
            values: {},
            items: [],
            missingFields: [...AUTOFILL_FIELDS],
            ambiguousFields: [],
            invalidFields: [],
        });
    });

    it("fills every field of a complete, valid answer", () => {
        // Arrange
        const sender = validParty();
        const receiver = validParty();
        const invoiceNumber = `INV-${faker.string.numeric(4)}`;
        const wire = emptyWire({
            sender,
            receiver,
            invoiceNumber,
            issueDate: "2026-03-10",
            dueDate: { iso: null, relativeDays: 30, phrase: "Net 30" },
            currency: "eur",
            paymentTerms: "Net 30",
            discount: "5%",
            tax: "19 %",
            shipping: "€ 12,50",
            items: [item({ quantity: "3", unitPrice: "1.200,00 €" })],
        });

        // Act
        const result = toAutofillResult(wire);

        // Assert
        expect(result.missingFields).toEqual([]);
        expect(result.invalidFields).toEqual([]);
        expect(result.ambiguousFields).toEqual([]);
        expect(result.values).toMatchObject({
            "sender.email": sender.email,
            "receiver.name": receiver.name,
            "details.invoiceNumber": invoiceNumber,
            "details.invoiceDate": "2026-03-10",
            "details.dueDate": { kind: "relative", days: 30, phrase: "Net 30" },
            "details.currency": "EUR",
            "details.discountDetails.amount": {
                amount: 5,
                amountType: "percentage",
            },
            "details.taxDetails.amount": {
                amount: 19,
                amountType: "percentage",
            },
            "details.shippingDetails.cost": {
                amount: 12.5,
                amountType: "amount",
            },
        });
        expect(result.items).toEqual([
            {
                name: wire.items[0].name,
                description: "",
                quantity: 3,
                unitPrice: 1200,
            },
        ]);
    });

    it("keeps valid fields when others fail Invoify's rules", () => {
        // Arrange
        const sender = { ...validParty(), email: "not-an-email" };

        // Act
        const result = toAutofillResult(emptyWire({ sender }));

        // Assert
        expect(result.values["sender.name"]).toBe(sender.name);
        expect(result.invalidFields).toEqual([
            { path: "sender.email", reason: expect.any(String) },
        ]);
    });

    it("rejects a name longer than Invoify allows", () => {
        // Arrange
        const sender = { ...emptyParty(), name: "x".repeat(51) };

        // Act
        const result = toAutofillResult(emptyWire({ sender }));

        // Assert
        expect(result.invalidFields.map(({ path }) => path)).toEqual([
            "sender.name",
        ]);
    });

    it("resolves '1.200' with the document's other numbers", () => {
        // Arrange
        const wire = emptyWire({
            tax: "1.200",
            items: [item({ unitPrice: "2.500,50" })],
        });

        // Act
        const result = toAutofillResult(wire);

        // Assert
        expect(result.values["details.taxDetails.amount"]).toEqual({
            amount: 1200,
            amountType: "amount",
        });
        expect(result.items[0].unitPrice).toBe(2500.5);
    });

    it("drops an item with an ambiguous price and says why", () => {
        // Arrange
        const wire = emptyWire({
            items: [item({ unitPrice: "1,200" }), item({ unitPrice: "1,200" })],
        });

        // Act
        const result = toAutofillResult(wire);

        // Assert
        expect(result.items).toEqual([]);
        expect(result.ambiguousFields.map(({ path }) => path)).toEqual([
            "items[0].unitPrice",
            "items[1].unitPrice",
        ]);
    });

    it("keeps valid items next to invalid ones, with source indexes", () => {
        // Arrange
        const wire = emptyWire({
            items: [
                item({ unitPrice: null }),
                item({
                    name: null,
                    description: null,
                    quantity: null,
                    unitPrice: null,
                }),
                item({ quantity: "0" }),
                item(),
            ],
        });

        // Act
        const result = toAutofillResult(wire);

        // Assert
        expect(result.items).toHaveLength(1);
        expect(result.invalidFields).toEqual([
            { path: "items[0].unitPrice", reason: "Not found in text" },
            { path: "items[2].quantity", reason: expect.any(String) },
        ]);
    });

    it("never reports a rejected item under a form path", () => {
        // Arrange
        const bad = () =>
            faker.helpers.arrayElement([
                item({ name: null }),
                item({ quantity: "0" }),
                item({ unitPrice: "-5" }),
                item({ unitPrice: "1,200" }),
            ]);
        const wires = faker.helpers.multiple(
            () =>
                emptyWire({
                    items: faker.helpers.multiple(
                        () => faker.helpers.arrayElement([bad(), item()]),
                        { count: { min: 1, max: 6 } }
                    ),
                }),
            { count: 100 }
        );

        // Act
        const results = wires.map(toAutofillResult);

        // Assert
        results.forEach((result) => {
            const paths = [
                ...result.ambiguousFields,
                ...result.invalidFields,
            ].map(({ path }) => path);
            paths.forEach((path) => {
                expect(path).toMatch(
                    /^items\[\d+\]\.(name|quantity|unitPrice)$/
                );
            });
        });
    });

    it("bills one unit when no quantity is stated", () => {
        // Arrange
        const wire = emptyWire({ items: [item({ quantity: null })] });

        // Act
        const result = toAutofillResult(wire);

        // Assert
        expect(result.items[0].quantity).toBe(1);
    });

    it.each([
        ["a bare dollar sign", { currency: "$" }, "details.currency"],
        [
            "a percentage over 100",
            { discount: "150%" },
            "details.discountDetails.amount",
        ],
        [
            "a negative shipping cost",
            { shipping: "-5" },
            "details.shippingDetails.cost",
        ],
        ["a negative tax", { tax: "-19%" }, "details.taxDetails.amount"],
        [
            "a percentage over 100 written as a word",
            { tax: "150 percent" },
            "details.taxDetails.amount",
        ],
        ["an unreal date", { issueDate: "2026-02-30" }, "details.invoiceDate"],
    ] as const)("rejects %s", (_label, overrides, path) => {
        // Arrange & Act
        const result = toAutofillResult(emptyWire(overrides));

        // Assert
        expect(result.invalidFields.map((issue) => issue.path)).toEqual([path]);
        expect(result.missingFields).not.toContain(path);
    });

    it.each([
        ["-€50", { amount: 50, amountType: "amount" }],
        ["−10%", { amount: 10, amountType: "percentage" }],
        ["- 12,50 €", { amount: 12.5, amountType: "amount" }],
    ] as const)(
        "reads the discount %j as taking off %j",
        (discount, charge) => {
            // Arrange & Act
            const result = toAutofillResult(emptyWire({ discount }));

            // Assert
            expect(result.values["details.discountDetails.amount"]).toEqual(
                charge
            );
            expect(result.invalidFields).toEqual([]);
        }
    );

    it.each(["10%", "10 %", "10 percent", "10 Percent", "10 per cent"])(
        "reads %j as a percentage",
        (tax) => {
            // Arrange & Act
            const result = toAutofillResult(emptyWire({ tax }));

            // Assert
            expect(result.values["details.taxDetails.amount"]).toEqual({
                amount: 10,
                amountType: "percentage",
            });
        }
    );

    it.each(["10", "€10", "10 EUR"])("reads %j as an amount", (tax) => {
        // Arrange & Act
        const result = toAutofillResult(emptyWire({ tax }));

        // Assert
        expect(result.values["details.taxDetails.amount"]).toEqual({
            amount: 10,
            amountType: "amount",
        });
    });

    it("rejects a fractional term as one field, not the whole answer", () => {
        // Arrange
        const answer = emptyWire({
            invoiceNumber: "INV-1",
            dueDate: { iso: null, relativeDays: 7.5, phrase: null },
        });

        // Act
        const parsed = wireSchema.safeParse(answer);
        const result = toAutofillResult(answer);

        // Assert
        expect(parsed.success).toBe(true);
        expect(result.values["details.invoiceNumber"]).toBe("INV-1");
        expect(result.invalidFields.map(({ path }) => path)).toEqual([
            "details.dueDate",
        ]);
    });

    it("flags a due date that contradicts the term and the issue date", () => {
        // Arrange
        const wire = emptyWire({
            issueDate: "2026-03-10",
            dueDate: { iso: "2026-03-20", relativeDays: 30, phrase: "Net 30" },
        });

        // Act
        const result = toAutofillResult(wire);

        // Assert
        expect(result.ambiguousFields.map(({ path }) => path)).toEqual([
            "details.dueDate",
        ]);
    });

    it("reports a conflicting field as ambiguous, even with a value", () => {
        // Arrange
        const wire = emptyWire({
            tax: "19%",
            discount: null,
            conflicting: ["tax", "discount"],
        });

        // Act
        const result = toAutofillResult(wire);

        // Assert
        expect(result.values).toEqual({});
        expect(result.ambiguousFields).toEqual([
            {
                path: "details.discountDetails.amount",
                reason: "The text gives more than one value",
            },
            {
                path: "details.taxDetails.amount",
                reason: "The text gives more than one value",
            },
        ]);
    });

    it("maps every name the model can report to its own field", () => {
        // Arrange
        const wire = emptyWire({ conflicting: [...CONFLICT_KEYS] });

        // Act
        const { ambiguousFields } = toAutofillResult(wire);

        // Assert
        const paths = new Set(ambiguousFields.map(({ path }) => path));
        expect(paths.size).toBe(CONFLICT_KEYS.length);
    });

    it("ignores a conflicting name that is not a field", () => {
        // Arrange
        const wire = emptyWire({
            tax: "19%",
            conflicting: [faker.string.uuid(), "sender", "__proto__"],
        });

        // Act
        const result = toAutofillResult(wire);

        // Assert
        expect(result.ambiguousFields).toEqual([]);
        expect(result.values["details.taxDetails.amount"]).toEqual({
            amount: 19,
            amountType: "percentage",
        });
    });

    it("does not check the due date against a conflicting issue date", () => {
        // Arrange
        const dueDate = { iso: "2026-01-10", relativeDays: null, phrase: null };
        const wire = emptyWire({ issueDate: "2026-03-01", dueDate });

        // Act
        const settled = toAutofillResult(wire);
        const unsettled = toAutofillResult({
            ...wire,
            conflicting: ["issueDate"],
        });

        // Assert
        expect(settled.values["details.dueDate"]).toBeUndefined();
        expect(unsettled.values["details.dueDate"]).toEqual({
            kind: "date",
            iso: "2026-01-10",
        });
    });

    it("puts every field in exactly one place for random answers", () => {
        // Arrange
        const maybe = (value: string) =>
            faker.helpers.arrayElement([null, value, faker.lorem.word()]);
        const wires = faker.helpers.multiple(
            () =>
                emptyWire({
                    sender: validParty(),
                    receiver: { ...emptyParty(), email: maybe("a@b.co") },
                    issueDate: maybe("2026-03-10"),
                    currency: maybe("USD"),
                    tax: maybe("1.200"),
                    conflicting: faker.helpers.arrayElements(CONFLICT_KEYS, {
                        min: 0,
                        max: 3,
                    }),
                    discount: maybe("10%"),
                    dueDate: {
                        iso: maybe("2026-04-09"),
                        relativeDays: faker.helpers.arrayElement([
                            null,
                            30,
                            -1,
                        ]),
                        phrase: null,
                    },
                }),
            { count: 100 }
        );

        // Act
        const results = wires.map(toAutofillResult);

        // Assert
        results.forEach((result) => {
            const places = AUTOFILL_FIELDS.map(
                (field) =>
                    Number(field in result.values) +
                    Number(result.missingFields.includes(field)) +
                    result.ambiguousFields.filter(({ path }) => path === field)
                        .length +
                    result.invalidFields.filter(({ path }) => path === field)
                        .length
            );
            expect(places).toEqual(AUTOFILL_FIELDS.map(() => 1));
        });
    });

    it("never echoes the extracted values in reasons", () => {
        // Arrange
        const sentinel = `SENTINEL${faker.string.alphanumeric(12)}`;
        const wire = emptyWire({
            sender: {
                ...emptyParty(),
                email: sentinel,
                name: sentinel.repeat(5),
            },
            currency: sentinel,
            tax: `${sentinel}%`,
            items: [item({ unitPrice: sentinel })],
        });

        // Act
        const result = toAutofillResult(wire);

        // Assert
        const reasons = JSON.stringify([
            result.ambiguousFields,
            result.invalidFields,
        ]);
        expect(result.invalidFields.length).toBeGreaterThan(0);
        expect(reasons).not.toContain(sentinel);
    });
});
