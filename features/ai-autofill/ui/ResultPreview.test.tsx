import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { PANEL_COPY } from "../copy";
import { mapResult } from "../mapper";
import { buttonLabels, buttonTypes, render, textOf } from "../testing/markup";
import type { AutofillResult } from "../types";
import { issueGroups, summaryRows } from "./panelModel";
import { ResultPreview } from "./ResultPreview";
import type { ResultPreviewProps } from "./ResultPreview";

const noop = () => undefined;

const result = (overrides: Partial<AutofillResult> = {}): AutofillResult => ({
    values: {},
    items: [],
    missingFields: [],
    ambiguousFields: [],
    invalidFields: [],
    ...overrides,
});

const props = (
    answer: AutofillResult,
    overrides: Partial<ResultPreviewProps> = {}
): ResultPreviewProps => {
    const mapped = mapResult(answer, {
        localToday: "2026-12-21",
        formInvoiceDate: undefined,
    });
    return {
        rows: summaryRows(mapped),
        items: mapped.items,
        groups: issueGroups(answer),
        askItemsMode: false,
        mode: "replace",
        onModeChange: noop,
        onApply: noop,
        onDiscard: noop,
        ...overrides,
    };
};

const filled = (): AutofillResult =>
    result({
        values: { "sender.name": faker.company.name() },
        items: [
            {
                name: faker.commerce.productName(),
                description: "",
                quantity: 2,
                unitPrice: 50,
            },
        ],
        missingFields: ["details.dueDate"],
        ambiguousFields: [
            { path: "details.taxDetails.amount", reason: "Two tax rates" },
        ],
    });

describe("ResultPreview", () => {
    it("shows a value with & and ' as typed", () => {
        // Arrange
        const name = "O'Keefe & Sons";
        const answer = result({ values: { "sender.name": name } });

        // Act
        const html = render(<ResultPreview {...props(answer)} />);

        // Assert
        expect(textOf(html)).toContain(name);
    });

    it("lists what will be filled and why the rest is empty", () => {
        // Arrange
        const answer = filled();

        // Act
        const html = render(<ResultPreview {...props(answer)} />);

        // Assert
        expect(textOf(html)).toContain(answer.values["sender.name"]);
        expect(html).toContain(PANEL_COPY.lineItems(1));
        expect(html).toContain("2 × 50 = 100");
        expect(html).toContain(PANEL_COPY.notFound);
        expect(html).toContain("Due Date");
        expect(html).toContain(PANEL_COPY.ambiguous);
        expect(html).toContain("Two tax rates");
        expect(buttonLabels(html)).toEqual([
            PANEL_COPY.apply,
            PANEL_COPY.discard,
        ]);
    });

    it("shows what a row replaces, and only on that row", () => {
        // Arrange
        const answer = result({
            values: {
                "sender.name": faker.company.name(),
                "sender.city": faker.location.city(),
            },
        });
        const current = faker.string.alpha(10);
        const plain = props(answer);
        const [first, ...rest] = plain.rows;

        // Act
        const html = render(
            <ResultPreview
                {...plain}
                rows={[{ ...first, replaces: current }, ...rest]}
            />
        );

        // Assert
        const text = textOf(html);
        expect(text).toContain(PANEL_COPY.replaces(current));
        expect(text.split("Replaces").length - 1).toBe(1);
    });

    it("offers no Apply when nothing can be filled", () => {
        // Arrange
        const answer = result({ missingFields: ["sender.name"] });

        // Act
        const html = render(<ResultPreview {...props(answer)} />);

        // Assert
        expect(html).toContain(PANEL_COPY.nothingToFill);
        expect(buttonLabels(html)).toEqual([PANEL_COPY.retry]);
    });

    it("asks Replace or Append only when told to, with the mode pressed", () => {
        // Arrange
        const answer = filled();

        // Act
        const without = render(<ResultPreview {...props(answer)} />);
        const withChoice = render(
            <ResultPreview
                {...props(answer, { askItemsMode: true, mode: "append" })}
            />
        );

        // Assert
        expect(without).not.toContain(PANEL_COPY.itemsQuestion);
        expect(withChoice).toContain(PANEL_COPY.itemsQuestion);
        expect(withChoice).toMatch(
            /aria-pressed="false"[^>]*>Replace current rows/
        );
        expect(withChoice).toMatch(/aria-pressed="true"[^>]*>Append rows/);
    });

    it("presses neither mode and blocks Apply until the user picks one", () => {
        // Arrange
        const answer = filled();

        // Act
        const html = render(
            <ResultPreview
                {...props(answer, { askItemsMode: true, mode: null })}
            />
        );

        // Assert
        expect(html).not.toContain('aria-pressed="true"');
        expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Apply to form/);
        expect(textOf(html)).toContain(PANEL_COPY.chooseItemsMode);
    });

    it("enables Apply once a mode is picked", () => {
        // Arrange
        const answer = filled();

        // Act
        const html = render(
            <ResultPreview
                {...props(answer, { askItemsMode: true, mode: "replace" })}
            />
        );

        // Assert
        expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Apply to form/);
        expect(textOf(html)).not.toContain(PANEL_COPY.chooseItemsMode);
    });

    it("needs no choice when the form has no real rows", () => {
        // Arrange
        const answer = filled();

        // Act
        const html = render(
            <ResultPreview
                {...props(answer, { askItemsMode: false, mode: null })}
            />
        );

        // Assert
        expect(html).not.toMatch(/<button[^>]*disabled=""[^>]*>Apply to form/);
        expect(textOf(html)).not.toContain(PANEL_COPY.chooseItemsMode);
    });

    it("has no button that could submit the invoice form", () => {
        // Arrange & Act
        const html = render(
            <ResultPreview {...props(filled(), { askItemsMode: true })} />
        );

        // Assert
        const types = buttonTypes(html);
        expect(types.length).toBeGreaterThan(0);
        types.forEach((type) => expect(type).toBe("button"));
    });
});
