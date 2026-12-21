import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { localIsoDate } from "../localDate";
import { formInvoiceIso, mapOptionsAt } from "./mapOptions";

const RUNS = 50;

const randomDay = (): Date => {
    const date = faker.date.between({ from: "2000-01-01", to: "2040-12-31" });
    return new Date(date.getFullYear(), date.getMonth(), date.getDate());
};

describe("formInvoiceIso", () => {
    it("reads the date picker's Date as its local day", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const day = randomDay();

            // Act
            const iso = formInvoiceIso(day);

            // Assert
            expect(iso).toBe(localIsoDate(day));
        }
    });

    it("reads a late-evening Date as that local day, not the UTC one", () => {
        // Arrange: 23:30 in São Paulo is already the next day in UTC.
        const lateEvening = new Date(2026, 11, 1, 23, 30);

        // Act
        const iso = formInvoiceIso(lateEvening);

        // Assert
        expect(iso).toBe("2026-12-01");
    });

    it("keeps a real YYYY-MM-DD string", () => {
        // Arrange
        const iso = "2026-02-28";

        // Act
        const read = formInvoiceIso(iso);

        // Assert
        expect(read).toBe(iso);
    });

    it.each([
        ["Invoify's empty default", ""],
        ["an invalid Date", new Date("not a date")],
        ["a day that does not exist", "2026-02-30"],
        ["another date format", "12/01/2026"],
        ["undefined", undefined],
        ["null", null],
        ["a number", 20261201],
    ])("treats %s as empty", (_name, value) => {
        // Arrange & Act
        const iso = formInvoiceIso(value);

        // Assert
        expect(iso).toBeUndefined();
    });
});

describe("mapOptionsAt", () => {
    it("takes today's local day and the form's invoice date", () => {
        // Arrange
        const now = new Date(2026, 11, 21, 23, 45);
        const invoiceDate = randomDay();

        // Act
        const options = mapOptionsAt(now, invoiceDate);

        // Assert
        expect(options).toEqual({
            localToday: "2026-12-21",
            formInvoiceDate: localIsoDate(invoiceDate),
        });
    });

    it("leaves the invoice date out when the form has none", () => {
        // Arrange
        const now = randomDay();

        // Act
        const options = mapOptionsAt(now, "");

        // Assert
        expect(options).toEqual({
            localToday: localIsoDate(now),
            formInvoiceDate: undefined,
        });
    });
});
