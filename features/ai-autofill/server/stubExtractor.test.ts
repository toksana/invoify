import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { AUTOFILL_FIELDS } from "../fields";
import { stubExtractor } from "./stubExtractor";

describe("stubExtractor", () => {
    it("reports every autofill field as missing and fills nothing", async () => {
        // Arrange
        const input = {
            text: faker.lorem.paragraph(),
            signal: new AbortController().signal,
        };

        // Act
        const result = await stubExtractor(input);

        // Assert
        expect(result).toEqual({
            values: {},
            items: [],
            missingFields: [...AUTOFILL_FIELDS],
            ambiguousFields: [],
            invalidFields: [],
        });
    });
});
