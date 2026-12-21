import { describe, expect, it } from "vitest";

import { countChars } from "./protocol";

describe("countChars", () => {
    it("counts code points, not UTF-16 units", () => {
        // Arrange
        const samples = { "Fête №1": 7, "😀😀": 2, "": 0, "a\u{1F680}b": 3 };

        // Act
        const counts = Object.keys(samples).map(countChars);

        // Assert
        expect(counts).toEqual(Object.values(samples));
    });
});
