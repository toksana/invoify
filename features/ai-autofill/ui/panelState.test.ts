import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { COPY } from "../copy";
import type { RequestErrorKind } from "../copy";
import { mapResult } from "../mapper";
import type { MapOptions } from "../mapper";
import type { AutofillResult } from "../types";
import {
    INITIAL_PANEL_STATE,
    eventForResponse,
    panelReducer,
} from "./panelState";
import type { PanelEvent, PanelState } from "./panelState";

const OPTIONS: MapOptions = {
    localToday: "2026-12-21",
    formInvoiceDate: undefined,
};

const RUNS = 200;

const answer = (): AutofillResult => ({
    values: { "sender.name": faker.company.name() },
    items: [],
    missingFields: [],
    ambiguousFields: [],
    invalidFields: [],
});

const answerEvent = (): PanelEvent => {
    const result = answer();
    return { type: "answer", result, mapped: mapResult(result, OPTIONS) };
};

const randomEvent = (): PanelEvent =>
    faker.helpers.arrayElement<() => PanelEvent>([
        () => ({ type: "submit" }),
        answerEvent,
        () => ({ type: "failed", message: faker.lorem.sentence() }),
        () => ({ type: "aborted" }),
        () => ({
            type: "applied",
            mapped: mapResult(answer(), OPTIONS),
        }),
        () => ({ type: "applyFailed" }),
        () => ({ type: "reset" }),
    ])();

const FAILURE_KINDS: RequestErrorKind[] = [
    "disabled",
    "bad_request",
    "too_long",
    "unavailable",
    "rate_limited",
    "daily_cap",
    "timeout",
    "failed",
    "network",
    "invalid_response",
];

describe("eventForResponse", () => {
    it("maps an answer for the preview", () => {
        // Arrange
        const result = answer();

        // Act
        const event = eventForResponse({ ok: true, result }, OPTIONS);

        // Assert
        expect(event).toEqual({
            type: "answer",
            result,
            mapped: mapResult(result, OPTIONS),
        });
    });

    it.each(FAILURE_KINDS)("shows the client's message for %s", (kind) => {
        // Arrange
        const message = COPY.requestError(kind);

        // Act
        const event = eventForResponse({ ok: false, kind, message }, OPTIONS);

        // Assert
        expect(event).toEqual({ type: "failed", message });
    });

    it("treats a cancelled request as no error", () => {
        // Arrange
        const message = COPY.requestError("aborted");

        // Act
        const event = eventForResponse(
            { ok: false, kind: "aborted", message },
            OPTIONS
        );

        // Assert
        expect(event).toEqual({ type: "aborted" });
    });

    it("reports an answer it cannot map as unexpected", () => {
        // Arrange
        const broken = {
            ...answer(),
            items: null,
        } as unknown as AutofillResult;

        // Act
        const event = eventForResponse({ ok: true, result: broken }, OPTIONS);

        // Assert
        expect(event).toEqual({
            type: "failed",
            message: COPY.requestError("invalid_response"),
        });
    });
});

describe("panelReducer", () => {
    it("goes idle → processing → preview → applied", () => {
        // Arrange
        const event = answerEvent();
        const written = mapResult(answer(), OPTIONS);
        const events: PanelEvent[] = [
            { type: "submit" },
            event,
            { type: "applied", mapped: written },
        ];

        // Act
        const states = events.reduce<PanelState[]>(
            (seen, next) => [
                ...seen,
                panelReducer(seen[seen.length - 1], next),
            ],
            [INITIAL_PANEL_STATE]
        );

        // Assert
        expect(states.map(({ status }) => status)).toEqual([
            "idle",
            "processing",
            "preview",
            "applied",
        ]);
    });

    it("keeps the answer and what the apply wrote", () => {
        // Arrange
        const event = answerEvent();
        const written = mapResult(answer(), OPTIONS);
        const preview = panelReducer(
            panelReducer(INITIAL_PANEL_STATE, { type: "submit" }),
            event
        );

        // Act
        const applied = panelReducer(preview, {
            type: "applied",
            mapped: written,
        });

        // Assert
        expect(preview).toEqual({
            status: "preview",
            result: event.type === "answer" ? event.result : undefined,
            mapped: event.type === "answer" ? event.mapped : undefined,
        });
        expect(applied).toEqual({
            status: "applied",
            result: event.type === "answer" ? event.result : undefined,
            mapped: written,
        });
    });

    it("shows a failure and goes back to idle when cancelled", () => {
        // Arrange
        const message = faker.lorem.sentence();
        const processing = panelReducer(INITIAL_PANEL_STATE, {
            type: "submit",
        });

        // Act
        const failed = panelReducer(processing, { type: "failed", message });
        const aborted = panelReducer(processing, { type: "aborted" });

        // Assert
        expect(failed).toEqual({ status: "error", message });
        expect(aborted).toEqual(INITIAL_PANEL_STATE);
    });

    it("only applies right after a preview, and only settles while processing", () => {
        for (let run = 0; run < RUNS; run++) {
            // Arrange
            const events = faker.helpers.multiple(randomEvent, {
                count: { min: 1, max: 12 },
            });

            // Act
            const states = events.reduce<PanelState[]>(
                (seen, event) => [
                    ...seen,
                    panelReducer(seen[seen.length - 1], event),
                ],
                [INITIAL_PANEL_STATE]
            );

            // Assert
            states.slice(1).forEach((state, index) => {
                const before = states[index];
                const event = events[index];
                if (state === before) return;
                if (state.status === "applied") {
                    expect(before.status).toBe("preview");
                }
                if (state.status === "preview") {
                    expect(before.status).toBe("processing");
                }
                if (state.status === "error") {
                    expect(before.status).toBe(
                        event.type === "applyFailed" ? "preview" : "processing"
                    );
                }
                if (event.type === "reset") {
                    expect(state).toEqual(INITIAL_PANEL_STATE);
                }
            });
        }
    });

    it("shows a failed apply as an error, only from a preview", () => {
        // Arrange
        const preview = panelReducer(
            panelReducer(INITIAL_PANEL_STATE, { type: "submit" }),
            answerEvent()
        );

        // Act
        const failed = panelReducer(preview, { type: "applyFailed" });
        const idle = panelReducer(INITIAL_PANEL_STATE, { type: "applyFailed" });

        // Assert
        expect(failed).toEqual({ status: "error", message: COPY.applyFailed });
        expect(idle).toBe(INITIAL_PANEL_STATE);
    });

    it("ignores a second submit while processing", () => {
        // Arrange
        const processing = panelReducer(INITIAL_PANEL_STATE, {
            type: "submit",
        });

        // Act
        const again = panelReducer(processing, { type: "submit" });

        // Assert
        expect(again).toBe(processing);
    });

    it("lets the user retry from an error or a preview", () => {
        // Arrange
        const error: PanelState = { status: "error", message: "x" };
        const preview = panelReducer(
            panelReducer(INITIAL_PANEL_STATE, { type: "submit" }),
            answerEvent()
        );

        // Act
        const statuses = [error, preview].map(
            (state) => panelReducer(state, { type: "submit" }).status
        );

        // Assert
        expect(statuses).toEqual(["processing", "processing"]);
    });
});
