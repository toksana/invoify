import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { SUPPORTED_CURRENCIES, normalizeCurrency } from "./currency";

const padded = (value: string) =>
    `${" ".repeat(faker.number.int(3))}${value}${" ".repeat(faker.number.int(3))}`;

describe("normalizeCurrency", () => {
    it("accepts every supported code, in any case and padding", () => {
        // Arrange
        const codes = [...SUPPORTED_CURRENCIES];

        // Act
        const results = codes.map((code) =>
            normalizeCurrency(padded(code.toLowerCase()))
        );

        // Assert
        results.forEach((result, index) => {
            expect(result).toEqual({ status: "ok", value: codes[index] });
        });
    });

    it.each(["BTC", "XAU", "VEF", "SLE", "ZWG"])(
        "accepts %j, which the Invoify dropdown offers",
        (code) => {
            // Arrange & Act
            const result = normalizeCurrency(code);

            // Assert
            expect(result).toEqual({ status: "ok", value: code });
        }
    );

    it.each([null, "", "   "])("reports %j as missing", (raw) => {
        // Arrange & Act
        const result = normalizeCurrency(raw);

        // Assert
        expect(result).toEqual({ status: "missing" });
    });

    it.each(["$", "€", "euro", "EU", "EURO", "XYZ", "XSU"])(
        "rejects %j instead of guessing",
        (raw) => {
            // Arrange & Act
            const result = normalizeCurrency(raw);

            // Assert
            expect(result.status).toBe("invalid");
        }
    );
});
