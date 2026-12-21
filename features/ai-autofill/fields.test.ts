import { describe, expect, it } from "vitest";

import { AUTOFILL_FIELDS } from "./fields";

describe("AUTOFILL_FIELDS", () => {
    it("lists each field once, as a dotted form path", () => {
        // Arrange
        const formPath = /^(sender|receiver|details)(\.[A-Za-z]+)+$/;

        // Act
        const unique = new Set(AUTOFILL_FIELDS);

        // Assert
        expect(unique.size).toBe(AUTOFILL_FIELDS.length);
        AUTOFILL_FIELDS.forEach((field) => {
            expect(field).toMatch(formPath);
        });
    });

    it("covers sender and receiver symmetrically", () => {
        // Arrange
        const partyFields = (party: string) =>
            AUTOFILL_FIELDS.filter((field) => field.startsWith(`${party}.`))
                .map((field) => field.slice(party.length + 1))
                .sort();

        // Act
        const sender = partyFields("sender");
        const receiver = partyFields("receiver");

        // Assert
        expect(sender).toEqual(receiver);
        expect(sender).toContain("email");
    });
});
