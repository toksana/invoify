import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { DEFAULT_MODEL, resolveModelId } from "./modelGenerate";

describe("resolveModelId", () => {
    it.each([
        ["unset", undefined],
        ["empty", ""],
        ["blank", "  \t "],
    ])("uses the default model when the variable is %s", (_label, value) => {
        // Arrange & Act
        const id = resolveModelId(value);

        // Assert
        expect(id).toBe(DEFAULT_MODEL);
    });

    it("uses the configured model, trimmed", () => {
        // Arrange
        const configured = `claude-${faker.lorem.word()}`;

        // Act
        const id = resolveModelId(`  ${configured}\n`);

        // Assert
        expect(id).toBe(configured);
    });
});
