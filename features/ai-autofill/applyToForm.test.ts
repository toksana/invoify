import { faker } from "@faker-js/faker";
import type { UseFormReturn } from "react-hook-form";
import { describe, expect, expectTypeOf, it } from "vitest";

import type { InvoiceType } from "@/types";

import {
    ITEMS_PATH,
    appliedMap,
    applyToForm,
    hasRealItems,
    isBlankRow,
    itemsToWrite,
    keptRows,
    planWrites,
    safeApplyAutofill,
    stillSuggested,
} from "./applyToForm";
import type {
    ApplyTarget,
    FormPort,
    ItemsMode,
    SetValueOptions,
} from "./applyToForm";
import { CHARGE_TYPE_PATHS, mapResult, toItemRow } from "./mapper";
import type {
    ChargeField,
    ItemRow,
    MapOptions,
    MappedAutofill,
} from "./mapper";
import type { AutofillResult, Charge } from "./types";

const RUNS = 50;
const MODES: readonly ItemsMode[] = ["replace", "append"];

/** Invoify's default row and the one "Add item" appends. */
const blankRow = () => ({
    name: "",
    description: "",
    quantity: 0,
    unitPrice: 0,
    total: 0,
});

/** A blank row as the inputs leave it after the user clears them. */
const clearedRow = () => ({
    name: "  ",
    description: "",
    quantity: faker.helpers.arrayElement(["", "0", 0]),
    unitPrice: faker.helpers.arrayElement(["", "0", 0]),
    total: 0,
});

const realRow = (): ItemRow =>
    toItemRow({
        name: faker.commerce.productName(),
        description: faker.helpers.arrayElement(["", faker.lorem.sentence()]),
        quantity: faker.number.int({ min: 1, max: 20 }),
        unitPrice: faker.number.float({
            min: 0.01,
            max: 900,
            fractionDigits: 2,
        }),
    });

const mixedRows = (): unknown[] =>
    faker.helpers.multiple(
        () => faker.helpers.arrayElement([blankRow, clearedRow, realRow])(),
        { count: { min: 0, max: 6 } }
    );

const incomingRows = (): ItemRow[] =>
    faker.helpers.multiple(realRow, { count: { min: 1, max: 4 } });

describe("isBlankRow", () => {
    it("treats Invoify's default row and a cleared row as blank", () => {
        // Arrange
        const rows = [blankRow(), clearedRow()];

        // Act
        const blank = rows.map(isBlankRow);

        // Assert
        expect(blank).toEqual([true, true]);
    });

    it("keeps a row with any one part filled", () => {
        // Arrange
        const parts = [
            { name: faker.commerce.productName() },
            { description: faker.lorem.word() },
            { quantity: faker.number.int({ min: 1, max: 9 }) },
            { unitPrice: "12.50" },
        ];

        // Act
        const blank = parts.map((part) =>
            isBlankRow({ ...blankRow(), ...part })
        );

        // Assert
        expect(blank).toEqual([false, false, false, false]);
    });

    it("treats a value that is not an object as no row", () => {
        // Arrange
        const values = [null, undefined, "row", 3, []];

        // Act
        const blank = values.map(isBlankRow);

        // Assert
        expect(blank).toEqual([true, true, true, true, true]);
    });
});

describe("hasRealItems", () => {
    it("is false for Invoify's default rows, an empty list and a non-list", () => {
        // Arrange
        const values = [
            [blankRow()],
            [blankRow(), clearedRow()],
            [],
            undefined,
        ];

        // Act
        const real = values.map(hasRealItems);

        // Assert
        expect(real).toEqual([false, false, false, false]);
    });

    it("is true as soon as one row is filled", () => {
        // Arrange
        const rows = faker.helpers.shuffle([
            blankRow(),
            clearedRow(),
            realRow(),
        ]);

        // Act
        const real = hasRealItems(rows);

        // Assert
        expect(real).toBe(true);
    });
});

describe("keptRows", () => {
    it("keeps every real row in order on append and none on replace", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const current = mixedRows();
            const real = current.filter((row) => !isBlankRow(row));

            // Act
            const appended = keptRows(current, "append");
            const replaced = keptRows(current, "replace");

            // Assert
            expect(appended).toEqual(real);
            expect(replaced).toEqual([]);
        }
    });
});

describe("itemsToWrite", () => {
    it("appends the new rows after the real current rows", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const current = mixedRows();
            const incoming = incomingRows();

            // Act
            const rows = itemsToWrite(current, incoming, "append");

            // Assert
            expect(rows).toEqual([
                ...current.filter((row) => !isBlankRow(row)),
                ...incoming,
            ]);
        }
    });

    it("replaces every current row with the new rows", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const current = mixedRows();
            const incoming = incomingRows();

            // Act
            const rows = itemsToWrite(current, incoming, "replace");

            // Assert
            expect(rows).toEqual(incoming);
        }
    });

    it.each(MODES)("leaves the rows alone with no new rows (%s)", (mode) => {
        // Arrange
        const current = [realRow(), realRow()];

        // Act
        const rows = itemsToWrite(current, [], mode);

        // Assert
        expect(rows).toBeUndefined();
    });
});

describe("FormPort", () => {
    it("accepts RHF's form, as slice 5 passes `useFormContext()`", () => {
        expectTypeOf<UseFormReturn<InvoiceType>>().toExtend<FormPort>();
    });
});

const OPTIONS: MapOptions = {
    localToday: "2026-12-21",
    formInvoiceDate: undefined,
};

const CHARGE_FIELDS = Object.keys(CHARGE_TYPE_PATHS) as ChargeField[];

const charge = (): Charge => ({
    amount: faker.number.float({ min: 0.01, max: 500, fractionDigits: 2 }),
    amountType: faker.helpers.arrayElement(["amount", "percentage"]),
});

const result = (overrides: Partial<AutofillResult> = {}): AutofillResult => ({
    values: {},
    items: [],
    missingFields: [],
    ambiguousFields: [],
    invalidFields: [],
    ...overrides,
});

/** An answer with a random subset of field kinds and 0–4 items. */
const randomResult = (): AutofillResult => {
    const maybe = <T>(value: T): T | undefined =>
        faker.datatype.boolean() ? value : undefined;
    return result({
        values: {
            "sender.name": maybe(faker.company.name()),
            "receiver.city": maybe(faker.location.city()),
            "details.invoiceDate": maybe("2026-12-01"),
            "details.dueDate": maybe({
                kind: "relative",
                days: faker.number.int({ min: 0, max: 90 }),
                phrase: null,
            }),
            "details.currency": maybe("EUR"),
            "details.discountDetails.amount": maybe(charge()),
            "details.taxDetails.amount": maybe(charge()),
            "details.shippingDetails.cost": maybe(charge()),
        },
        items: faker.helpers
            .multiple(realRow, { count: { min: 0, max: 4 } })
            .map(({ name, description, quantity, unitPrice }) => ({
                name,
                description,
                quantity,
                unitPrice,
            })),
    });
};

const randomMapped = (): MappedAutofill => mapResult(randomResult(), OPTIONS);

type Call =
    | {
          kind: "set";
          path: string;
          value: unknown;
          options: SetValueOptions;
      }
    | { kind: "type"; field: ChargeField; type: Charge["amountType"] };

/** A port that records every call in order and holds `currentItems`. */
const fakeTarget = (currentItems: unknown = [blankRow()]) => {
    const calls: Call[] = [];
    const target: ApplyTarget = {
        form: {
            setValue: (path, value, options) => {
                calls.push({ kind: "set", path, value, options });
            },
            getValues: () => currentItems,
        },
        setChargeType: (field, type) => {
            calls.push({ kind: "type", field, type });
        },
    };
    const sets = () =>
        calls.flatMap((call) => (call.kind === "set" ? [call] : []));
    return { target, calls, sets };
};

const indexOfSet = (calls: Call[], path: string): number =>
    calls.findIndex((call) => call.kind === "set" && call.path === path);

const indexOfType = (calls: Call[], field: ChargeField): number =>
    calls.findIndex((call) => call.kind === "type" && call.field === field);

describe("applyToForm", () => {
    it("sets a charge's type, then its type state, then its amount", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const answer = randomResult();
            const mapped = mapResult(answer, OPTIONS);
            const { target, calls } = fakeTarget();
            const applied = CHARGE_FIELDS.filter(
                (field) => answer.values[field] !== undefined
            );

            // Act
            applyToForm(target, mapped, "replace");

            // Assert
            applied.forEach((field) => {
                const typeWrite = indexOfSet(calls, CHARGE_TYPE_PATHS[field]);
                const typeState = indexOfType(calls, field);
                expect(typeWrite).toBeGreaterThanOrEqual(0);
                expect(typeState).toBe(typeWrite + 1);
                expect(indexOfSet(calls, field)).toBe(typeState + 1);
            });
        }
    });

    it("sets each applied charge's type state once, with the mapped type", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const answer = randomResult();
            const { target, calls } = fakeTarget();

            // Act
            applyToForm(target, mapResult(answer, OPTIONS), "append");

            // Assert
            const typeCalls = calls.flatMap((call) =>
                call.kind === "type" ? [[call.field, call.type]] : []
            );
            const expected = CHARGE_FIELDS.flatMap((field) => {
                const value = answer.values[field];
                return value === undefined ? [] : [[field, value.amountType]];
            });
            expect(typeCalls).toEqual(expected);
        }
    });

    it("writes only the mapped paths and the rows, each once", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const mapped = randomMapped();
            const { target, sets } = fakeTarget();
            const expected = [
                ...mapped.entries.map(({ path }) => path),
                ...(mapped.items.length > 0 ? [ITEMS_PATH] : []),
            ];

            // Act
            applyToForm(target, mapped, "replace");

            // Assert
            expect(sets().map(({ path }) => path)).toEqual(expected);
        }
    });

    it("writes the rows last, in one call", () => {
        // Arrange
        const mapped = mapResult(
            result({
                values: { "sender.name": faker.company.name() },
                items: [{ ...realRow() }],
            }),
            OPTIONS
        );
        const current = [realRow()];
        const { target, sets } = fakeTarget(current);

        // Act
        applyToForm(target, mapped, "append");

        // Assert
        const itemWrites = sets().filter(({ path }) => path === ITEMS_PATH);
        expect(itemWrites).toHaveLength(1);
        expect(sets().at(-1)?.path).toBe(ITEMS_PATH);
        expect(itemWrites[0].value).toEqual([...current, ...mapped.items]);
    });

    it("marks every write dirty and validates it", () => {
        // Arrange
        const mapped = randomMapped();
        const { target, sets } = fakeTarget();

        // Act
        applyToForm(target, mapped, "replace");

        // Assert
        sets().forEach(({ options }) => {
            expect(options).toEqual({
                shouldDirty: true,
                shouldValidate: true,
            });
        });
    });
});

describe("planWrites", () => {
    it.each(MODES)("adds no rows write without new rows (%s)", (mode) => {
        // Arrange
        const mapped = mapResult(
            result({ values: { "details.currency": "EUR" } }),
            OPTIONS
        );

        // Act
        const plan = planWrites(mapped, [realRow()], mode);

        // Assert
        expect(plan.writes).toEqual(mapped.entries);
    });

    it("starts the new rows after the kept rows on append, at 0 on replace", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const current = mixedRows();
            const mapped = randomMapped();

            // Act
            const appended = planWrites(mapped, current, "append");
            const replaced = planWrites(mapped, current, "replace");

            // Assert
            expect(appended.itemsStart).toBe(
                keptRows(current, "append").length
            );
            expect(replaced.itemsStart).toBe(0);
        }
    });
});

describe("appliedMap", () => {
    it("holds the scalar fields but no charge types", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const mapped = randomMapped();
            const typePaths: string[] = Object.values(CHARGE_TYPE_PATHS);
            const scalars = mapped.entries.filter(
                ({ path }) => !typePaths.includes(path)
            );

            // Act
            const applied = appliedMap(mapped, 0);

            // Assert
            scalars.forEach(({ path, value }) => {
                expect(applied.get(path)).toBe(value);
            });
            typePaths.forEach((path) => {
                expect(applied.has(path)).toBe(false);
            });
        }
    });

    it("marks only the new rows' parts, from their place in the form", () => {
        // Arrange
        const start = faker.number.int({ min: 0, max: 5 });
        const row = { ...realRow(), description: faker.lorem.word() };
        const mapped: MappedAutofill = { entries: [], items: [row], notes: {} };

        // Act
        const applied = appliedMap(mapped, start);

        // Assert
        expect([...applied]).toEqual([
            [`details.items[${start}].name`, row.name],
            [`details.items[${start}].description`, row.description],
            [`details.items[${start}].quantity`, row.quantity],
            [`details.items[${start}].unitPrice`, row.unitPrice],
        ]);
    });

    it("leaves out an empty description", () => {
        // Arrange
        const row = { ...realRow(), description: "" };
        const mapped: MappedAutofill = { entries: [], items: [row], notes: {} };

        // Act
        const applied = appliedMap(mapped, 0);

        // Assert
        expect(applied.has("details.items[0].description")).toBe(false);
    });
});

describe("stillSuggested", () => {
    const date = new Date(2026, 11, 1);

    it("keeps unchanged values, a copied Date and a number typed back", () => {
        // Arrange
        const applied = new Map<string, unknown>([
            ["sender.name", "Acme"],
            ["details.invoiceDate", date],
            ["details.taxDetails.amount", 19],
        ]);
        const form: Record<string, unknown> = {
            "sender.name": "Acme",
            "details.invoiceDate": new Date(date.getTime()),
            "details.taxDetails.amount": "19",
        };

        // Act
        const kept = stillSuggested(applied, (path) => form[path]);

        // Assert
        expect(kept).toEqual([
            "sender.name",
            "details.invoiceDate",
            "details.taxDetails.amount",
        ]);
    });

    it("drops edited values", () => {
        // Arrange
        const applied = new Map<string, unknown>([
            ["sender.name", "Acme"],
            ["details.invoiceDate", date],
            ["details.taxDetails.amount", 0],
            ["details.items[0].quantity", 2],
        ]);
        const form: Record<string, unknown> = {
            "sender.name": "Acme Ltd",
            "details.invoiceDate": new Date(2026, 11, 2),
            "details.taxDetails.amount": "",
            "details.items[0].quantity": undefined,
        };

        // Act
        const kept = stillSuggested(applied, (path) => form[path]);

        // Assert
        expect(kept).toEqual([]);
    });

    it("is empty for an empty map", () => {
        // Arrange
        const applied = new Map<string, unknown>();

        // Act
        const kept = stillSuggested(applied, () => "anything");

        // Assert
        expect(kept).toEqual([]);
    });
});

describe("safeApplyAutofill", () => {
    it("writes nothing when the user's today is not a real day", () => {
        // Arrange
        const { target, calls } = fakeTarget();
        const options = { ...OPTIONS, localToday: "2026-02-30" };

        // Act
        const outcome = safeApplyAutofill(
            target,
            randomResult(),
            options,
            "replace"
        );

        // Assert
        expect(outcome).toEqual({ ok: false, errorName: "RangeError" });
        expect(calls).toEqual([]);
    });

    it("writes nothing for an answer whose items are not a list", () => {
        // Arrange
        const { target, calls } = fakeTarget();
        const answer = {
            ...result({ values: { "sender.name": faker.company.name() } }),
            items: "none",
        } as unknown as AutofillResult;

        // Act
        const outcome = safeApplyAutofill(target, answer, OPTIONS, "append");

        // Assert
        expect(outcome).toEqual({ ok: false, errorName: "TypeError" });
        expect(calls).toEqual([]);
    });

    it("returns what applyToForm applied for a good answer", () => {
        // Arrange
        const answer = randomResult();
        const safe = fakeTarget();
        const direct = fakeTarget();

        // Act
        const outcome = safeApplyAutofill(
            safe.target,
            answer,
            OPTIONS,
            "replace"
        );
        const expected = applyToForm(
            direct.target,
            mapResult(answer, OPTIONS),
            "replace"
        );

        // Assert
        expect(outcome).toEqual({
            ok: true,
            applied: expected,
            mapped: mapResult(answer, OPTIONS),
        });
        expect(safe.calls).toEqual(direct.calls);
    });
});
