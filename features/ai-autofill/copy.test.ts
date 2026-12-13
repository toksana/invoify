import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { COPY, dayCount } from "./copy";
import type { CountBaseKind, RequestErrorKind } from "./copy";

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
