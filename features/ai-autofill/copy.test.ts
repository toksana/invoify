import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { WIZARD_STEP_COUNT } from "@/lib/wizardSteps";

import { COPY, FIELD_LABELS, PANEL_COPY, STEP_LABELS, dayCount } from "./copy";
import type { CountBaseKind, RequestErrorKind } from "./copy";
import { AUTOFILL_FIELDS } from "./fields";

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

describe("COPY.requestError", () => {
    const KINDS: RequestErrorKind[] = [
        "disabled",
        "bad_request",
        "too_long",
        "unavailable",
        "rate_limited",
        "daily_cap",
        "timeout",
        "failed",
        "network",
        "invalid_response",
        "aborted",
    ];

    it.each(KINDS)("has a message for %s", (kind) => {
        // Arrange & Act
        const message = COPY.requestError(kind);

        // Assert
        expect(message.trim()).not.toBe("");
    });

    it("gives every kind its own message", () => {
        // Arrange & Act
        const messages = new Set(KINDS.map((kind) => COPY.requestError(kind)));

        // Assert
        expect(messages.size).toBe(KINDS.length);
    });

    it("names the wait of a rate limit", () => {
        // Arrange
        const seconds = faker.number.int({ min: 2, max: 60 });

        // Act
        const message = COPY.requestError("rate_limited", seconds);

        // Assert
        expect(message).toBe(
            `Too many requests. Try again in ${seconds} seconds.`
        );
    });

    it("uses the singular for one second", () => {
        // Arrange & Act
        const message = COPY.requestError("rate_limited", 1);

        // Assert
        expect(message).toBe("Too many requests. Try again in 1 second.");
    });

    it("falls back to a minute when no wait is known", () => {
        // Arrange & Act
        const message = COPY.requestError("rate_limited");

        // Assert
        expect(message).toBe("Too many requests. Try again in a minute.");
    });

    it("ignores a wait for other kinds", () => {
        // Arrange
        const seconds = faker.number.int({ min: 1, max: 86_400 });

        // Act
        const message = COPY.requestError("daily_cap", seconds);

        // Assert
        expect(message).toBe(COPY.requestError("daily_cap"));
    });
});

describe("FIELD_LABELS", () => {
    it("gives every autofill field its own label", () => {
        // Arrange
        const labels = AUTOFILL_FIELDS.map((field) => FIELD_LABELS[field]);

        // Act
        const distinct = new Set(labels);

        // Assert
        labels.forEach((label) => expect(label.trim()).not.toBe(""));
        expect(distinct.size).toBe(AUTOFILL_FIELDS.length);
    });
});

describe("STEP_LABELS", () => {
    it("names every wizard step", () => {
        // Arrange & Act
        const count = STEP_LABELS.length;

        // Assert
        expect(count).toBe(WIZARD_STEP_COUNT);
    });
});

describe("COPY.fieldLabel", () => {
    it("uses the form's label for an autofill field", () => {
        // Arrange
        const field = faker.helpers.arrayElement(AUTOFILL_FIELDS);

        // Act
        const label = COPY.fieldLabel(field);

        // Assert
        expect(label).toBe(FIELD_LABELS[field]);
    });

    it.each([
        ["name", "Name"],
        ["description", "Description"],
        ["quantity", "Quantity"],
        ["unitPrice", "Rate"],
    ])("numbers an item's %s from 1, in text and form paths", (part, name) => {
        // Arrange
        const index = faker.number.int({ min: 0, max: 50 });

        // Act
        const labels = [
            COPY.fieldLabel(`items[${index}].${part}`),
            COPY.fieldLabel(`details.items[${index}].${part}`),
        ];

        // Assert
        expect(labels).toEqual([
            `Item ${index + 1}: ${name}`,
            `Item ${index + 1}: ${name}`,
        ]);
    });

    it("shows an unknown path or item part as is", () => {
        // Arrange
        const path = `details.${faker.lorem.word()}`;

        // Act
        const labels = [COPY.fieldLabel(path), COPY.fieldLabel("items[0].sku")];

        // Assert
        expect(labels).toEqual([path, "Item 1: sku"]);
    });
});

describe("PANEL_COPY", () => {
    it.each([
        [0, "0 / 12,000"],
        [1234, "1,234 / 12,000"],
        [12000, "12,000 / 12,000"],
    ])("counts %d characters with thousands separators", (chars, text) => {
        // Arrange & Act
        const counter = PANEL_COPY.counter(chars, 12_000);

        // Assert
        expect(counter).toBe(text);
    });

    it.each([
        [1, "1 line item", "1 field filled by AI"],
        [2, "2 line items", "2 fields filled by AI"],
        [0, "0 line items", "0 fields filled by AI"],
    ])("pluralizes %d", (n, items, fields) => {
        // Arrange & Act
        const texts = [PANEL_COPY.lineItems(n), PANEL_COPY.filledCount(n)];

        // Assert
        expect(texts).toEqual([items, fields]);
    });

    it("names the limit in the too-long message", () => {
        // Arrange & Act
        const message = PANEL_COPY.tooLong(12_000);

        // Assert
        expect(message).toContain("12,000 characters");
    });
});
