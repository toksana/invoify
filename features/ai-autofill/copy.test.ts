import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { COPY, dayCount } from "./copy";
import type { CountBaseKind } from "./copy";

describe("dayCount", () => {
    it.each([
        [0, "0 days"],
        [1, "1 day"],
        [2, "2 days"],
        [365, "365 days"],
    ])("%d → %s", (days, expected) => {
        // Arrange & Act
        const text = dayCount(days);

        // Assert
        expect(text).toBe(expected);
    });
});

describe("COPY.dueDateNote", () => {
    it.each<[CountBaseKind, string]>([
        ["textInvoiceDate", "the invoice date"],
        ["formInvoiceDate", "the invoice date in the form"],
        ["today", "today"],
    ])("names the %s base", (base, label) => {
        // Arrange
        const days = faker.number.int({ min: 2, max: 365 });

        // Act
        const note = COPY.dueDateNote({ phrase: `Net ${days}`, days, base });

        // Assert
        expect(note).toBe(
            `Computed from "Net ${days}": ${label} + ${days} days`
        );
    });

    it("quotes the day count when the text gives no phrase", () => {
        // Arrange & Act
        const note = COPY.dueDateNote({ phrase: null, days: 1, base: "today" });

        // Assert
        expect(note).toBe('Computed from "1 day": today + 1 day');
    });
});
