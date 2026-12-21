import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { PANEL_COPY } from "../copy";
import { buttonLabels, buttonTypes, render } from "../testing/markup";
import { AppliedView } from "./AppliedView";
import type { AppliedViewProps } from "./AppliedView";
import type { SummaryRow } from "./panelModel";

const noop = () => undefined;

const row = (path: string, step: number, stepLabel: string): SummaryRow => ({
    path,
    label: faker.lorem.word(),
    value: faker.lorem.word(),
    step,
    stepLabel,
});

const props = (
    overrides: Partial<AppliedViewProps> = {}
): AppliedViewProps => ({
    rows: [],
    itemCount: 0,
    groups: { missing: [], ambiguous: [], invalid: [] },
    activeStep: 0,
    onGoToStep: noop,
    onAnother: noop,
    ...overrides,
});

describe("AppliedView", () => {
    it("links only the fields that are on another step", () => {
        // Arrange
        const rows = [
            row("sender.name", 0, "From & To"),
            row("details.currency", 1, "Invoice Details"),
            row("details.paymentTerms", 4, "Summary"),
        ];

        // Act
        const html = render(
            <AppliedView {...props({ rows, activeStep: 1 })} />
        );

        // Assert
        expect(buttonLabels(html)).toEqual([
            PANEL_COPY.onStep("From & To"),
            PANEL_COPY.onStep("Summary"),
            PANEL_COPY.another,
        ]);
    });

    it("counts the line items still filled by the AI", () => {
        // Arrange & Act
        const html = render(<AppliedView {...props({ itemCount: 3 })} />);

        // Assert
        expect(html).toContain(PANEL_COPY.lineItems(3));
        expect(html).not.toContain(PANEL_COPY.allEdited);
    });

    it("says so when the user has changed every filled field", () => {
        // Arrange & Act
        const html = render(<AppliedView {...props()} />);

        // Assert
        expect(html).toContain(PANEL_COPY.allEdited);
    });

    it("has no button that could submit the invoice form", () => {
        // Arrange
        const rows = [row("details.paymentTerms", 4, "Summary")];

        // Act
        const html = render(<AppliedView {...props({ rows })} />);

        // Assert
        expect(buttonTypes(html)).toEqual(["button", "button"]);
    });
});
