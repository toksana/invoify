import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { nextSuggested } from "./suggested";

const appliedOf = (entries: [string, unknown][]) => new Map(entries);

describe("nextSuggested", () => {
    it("returns the same list when no marked field changed", () => {
        // Arrange
        const name = faker.company.name();
        const applied = appliedOf([["sender.name", name]]);
        const previous = ["sender.name"];

        // Act
        const next = nextSuggested(previous, applied, () => name);

        // Assert
        expect(next).toBe(previous);
    });

    it("returns a new list without the field the user edited", () => {
        // Arrange
        const form: Record<string, unknown> = {
            "sender.name": "Acme",
            "details.currency": "USD",
        };
        const applied = appliedOf([
            ["sender.name", "Acme"],
            ["details.currency", "EUR"],
        ]);
        const previous = ["sender.name", "details.currency"];

        // Act
        const next = nextSuggested(previous, applied, (path) => form[path]);

        // Assert
        expect(next).toEqual(["sender.name"]);
        expect(next).not.toBe(previous);
    });

    it("notices a different list of the same length", () => {
        // Arrange
        const form: Record<string, unknown> = {
            "sender.name": "Acme",
            "sender.city": "Lisbon",
            "sender.country": "Portugal",
        };
        const applied = appliedOf(Object.entries(form));
        const previous = ["sender.name", "sender.zipCode", "sender.city"];

        // Act
        const next = nextSuggested(previous, applied, (path) => form[path]);

        // Assert
        expect(next).toEqual(["sender.name", "sender.city", "sender.country"]);
    });

    it("marks every applied field again when they all hold their values", () => {
        // Arrange
        const entries: [string, unknown][] = [
            ["sender.email", faker.internet.email()],
            ["details.items[0].quantity", 3],
        ];
        const form = Object.fromEntries(entries);

        // Act
        const next = nextSuggested(
            [],
            appliedOf(entries),
            (path) => form[path]
        );

        // Assert
        expect(next).toEqual(["sender.email", "details.items[0].quantity"]);
    });
});
