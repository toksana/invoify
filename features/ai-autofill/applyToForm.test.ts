import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import {
    hasRealItems,
    isBlankRow,
    itemsToWrite,
    keptRows,
} from "./applyToForm";
import type { ItemsMode } from "./applyToForm";
import { toItemRow } from "./mapper";
import type { ItemRow } from "./mapper";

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
