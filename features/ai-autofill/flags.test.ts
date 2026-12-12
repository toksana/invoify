import { faker } from "@faker-js/faker";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
    isAiAutofillEnabledClient,
    isAiAutofillEnabledServer,
    parseFlag,
} from "./flags";

describe("parseFlag", () => {
    it.each(["true", "TRUE", " True ", "true\n"])(
        "enables the feature for %j",
        (value) => {
            // Arrange & Act
            const enabled = parseFlag(value);

            // Assert
            expect(enabled).toBe(true);
        }
    );

    it.each([undefined, "", "false", "0", "1", "yes", "on", "truthy"])(
        "keeps the feature off for %j",
        (value) => {
            // Arrange & Act
            const enabled = parseFlag(value);

            // Assert
            expect(enabled).toBe(false);
        }
    );

    it("keeps the feature off for any random word that is not 'true'", () => {
        // Arrange
        const words = faker.helpers
            .multiple(() => faker.lorem.word(), { count: 50 })
            .filter((word) => word.toLowerCase() !== "true");

        // Act
        const results = words.map(parseFlag);

        // Assert
        expect(results).not.toContain(true);
    });
});

describe("environment readers", () => {
    afterEach(() => {
        vi.unstubAllEnvs();
    });

    it("reads the server flag only from AI_AUTOFILL_ENABLED", () => {
        // Arrange
        vi.stubEnv("AI_AUTOFILL_ENABLED", "true");
        vi.stubEnv("NEXT_PUBLIC_AI_AUTOFILL_ENABLED", "false");

        // Act
        const server = isAiAutofillEnabledServer();
        const client = isAiAutofillEnabledClient();

        // Assert
        expect(server).toBe(true);
        expect(client).toBe(false);
    });

    it("reads the client flag only from NEXT_PUBLIC_AI_AUTOFILL_ENABLED", () => {
        // Arrange
        vi.stubEnv("AI_AUTOFILL_ENABLED", "false");
        vi.stubEnv("NEXT_PUBLIC_AI_AUTOFILL_ENABLED", "true");

        // Act
        const server = isAiAutofillEnabledServer();
        const client = isAiAutofillEnabledClient();

        // Assert
        expect(server).toBe(false);
        expect(client).toBe(true);
    });

    it("is off when neither variable is set", () => {
        // Arrange
        vi.stubEnv("AI_AUTOFILL_ENABLED", undefined);
        vi.stubEnv("NEXT_PUBLIC_AI_AUTOFILL_ENABLED", undefined);

        // Act & Assert
        expect(isAiAutofillEnabledServer()).toBe(false);
        expect(isAiAutofillEnabledClient()).toBe(false);
    });
});
