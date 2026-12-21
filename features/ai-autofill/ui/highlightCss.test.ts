import { faker } from "@faker-js/faker";
import { describe, expect, it, vi } from "vitest";

import { AUTOFILL_FIELDS } from "../fields";
import { HIGHLIGHT_DECLARATIONS, buildHighlightCss } from "./highlightCss";

/** Escapes what can end a quoted attribute value, as `CSS.escape` does. */
const escapeStub = (value: string): string =>
    value.replace(/["\\]/g, (char) => `\\${char}`);

const itemPath = (): string =>
    `details.items[${faker.number.int({ min: 0, max: 20 })}].${faker.helpers.arrayElement(
        ["name", "description", "quantity", "unitPrice"]
    )}`;

const randomPaths = (): string[] =>
    faker.helpers.multiple(
        () =>
            faker.datatype.boolean()
                ? faker.helpers.arrayElement(AUTOFILL_FIELDS)
                : itemPath(),
        { count: { min: 1, max: 12 } }
    );

const RUNS = 50;

describe("buildHighlightCss", () => {
    it("is empty without paths", () => {
        // Arrange
        const paths: string[] = [];

        // Act
        const css = buildHighlightCss(paths, escapeStub);

        // Assert
        expect(css).toBe("");
    });

    it("selects every path by name and by data-field", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const paths = randomPaths();

            // Act
            const css = buildHighlightCss(paths, escapeStub);

            // Assert
            paths.forEach((path) => {
                expect(css).toContain(`[name="${path}"]`);
                expect(css).toContain(`[data-field="${path}"]`);
            });
        }
    });

    it("builds one rule with two selectors per distinct path", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const paths = randomPaths();
            const distinct = new Set(paths).size;

            // Act
            const css = buildHighlightCss(paths, escapeStub);

            // Assert
            const [selectors, body] = css.split(" {\n");
            expect(selectors.split(",\n")).toHaveLength(distinct * 2);
            expect(body).toBe(`    ${HIGHLIGHT_DECLARATIONS}\n}`);
        }
    });

    it("escapes each distinct path once", () => {
        // Arrange
        const path = faker.helpers.arrayElement(AUTOFILL_FIELDS);
        const escape = vi.fn(escapeStub);

        // Act
        buildHighlightCss([path, path, path], escape);

        // Assert
        expect(escape.mock.calls).toEqual([[path]]);
    });

    it("keeps a quote or backslash inside the attribute value", () => {
        // Arrange
        const path = 'sender.name"] , body { x: 1 } [a="\\';

        // Act
        const css = buildHighlightCss([path], escapeStub);

        // Assert
        const escaped = 'sender.name\\"] , body { x: 1 } [a=\\"\\\\';
        expect(css).toContain(`[name="${escaped}"]`);
        expect(css).toContain(`[data-field="${escaped}"]`);
    });

    it("takes any iterable, such as the keys of the applied map", () => {
        // Arrange
        const applied = new Map<string, unknown>([
            ["sender.email", faker.internet.email()],
            ["details.items[0].name", faker.commerce.productName()],
        ]);

        // Act
        const css = buildHighlightCss(applied.keys(), escapeStub);

        // Assert
        expect(css).toContain('[name="sender.email"]');
        expect(css).toContain('[data-field="details.items[0].name"]');
    });
});
