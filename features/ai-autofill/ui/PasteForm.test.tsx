import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { PANEL_COPY } from "../copy";
import { MAX_TEXT_CHARS } from "../protocol";
import { buttonLabels, buttonTypes, render } from "../testing/markup";
import { PasteForm } from "./PasteForm";
import type { PasteFormProps } from "./PasteForm";

const noop = () => undefined;

const props = (overrides: Partial<PasteFormProps> = {}): PasteFormProps => ({
    text: "",
    onTextChange: noop,
    onSubmit: noop,
    onCancel: noop,
    processing: false,
    ...overrides,
});

describe("PasteForm", () => {
    it("shows the privacy notice and the counter", () => {
        // Arrange
        const text = faker.lorem.sentence();

        // Act
        const html = render(<PasteForm {...props({ text })} />);

        // Assert
        expect(html).toContain(PANEL_COPY.privacy);
        expect(html).toContain(
            PANEL_COPY.counter(Array.from(text).length, MAX_TEXT_CHARS)
        );
    });

    it("disables Extract for blank text", () => {
        // Arrange & Act
        const html = render(<PasteForm {...props({ text: "  \n" })} />);

        // Assert
        expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Extract fields/);
    });

    it("enables Extract for text within the limit", () => {
        // Arrange & Act
        const html = render(
            <PasteForm {...props({ text: "Invoice for Acme" })} />
        );

        // Assert
        expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Extract fields/);
    });

    it("refuses text over the limit and says so", () => {
        // Arrange
        const text = "x".repeat(MAX_TEXT_CHARS + 1);

        // Act
        const html = render(<PasteForm {...props({ text })} />);

        // Assert
        expect(html).toContain(PANEL_COPY.tooLong(MAX_TEXT_CHARS));
        expect(html).toContain('aria-invalid="true"');
        expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Extract fields/);
    });

    it("shows Processing... and Cancel while a request runs", () => {
        // Arrange & Act
        const html = render(
            <PasteForm {...props({ text: "Invoice", processing: true })} />
        );

        // Assert
        expect(buttonLabels(html)).toEqual([
            PANEL_COPY.processing,
            PANEL_COPY.cancel,
        ]);
        expect(html).toMatch(/<textarea[^>]*disabled=""/);
    });

    it("announces an error", () => {
        // Arrange
        const error = faker.lorem.sentence();

        // Act
        const html = render(<PasteForm {...props({ error })} />);

        // Assert
        expect(html).toContain(
            `<p role="alert" class="text-sm text-destructive">${error}</p>`
        );
    });

    it("has no button that could submit the invoice form", () => {
        // Arrange & Act
        const html = render(<PasteForm {...props({ processing: true })} />);

        // Assert
        expect(buttonTypes(html)).toEqual(["button", "button"]);
        expect(html).not.toContain("<form");
    });
});
