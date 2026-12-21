import { faker } from "@faker-js/faker";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { DAILY_CAP_CODE, MAX_TEXT_CHARS } from "../protocol";
import { brokenBody, streamInit } from "../testing/brokenBody";
import type { AutofillResult, Extractor } from "../types";
import { ValidationRetryFailedError } from "./errors";
import { handleAutofill } from "./handler";
import type { AutofillDeps, AutofillLogEntry } from "./handler";
import { createDailyCap } from "./limits";

const NOW = new Date("2026-03-10T09:30:00Z");

const emptyResult: AutofillResult = {
    values: {},
    items: [],
    missingFields: [],
    ambiguousFields: [],
    invalidFields: [],
};

const makeDeps = (overrides: Partial<AutofillDeps> = {}) => {
    const extract = vi.fn<Extractor>(async () => emptyResult);
    const logs: AutofillLogEntry[] = [];
    const deps: AutofillDeps = {
        isEnabled: () => true,
        resolveCaller: () => ({ clientKey: faker.internet.ipv4() }),
        rateLimit: () => ({
            allowed: true,
            remaining: 9,
            retryAfterSeconds: 0,
        }),
        dailyCap: createDailyCap(100, () => NOW),
        extract,
        now: () => NOW,
        timeoutMs: 1_000,
        log: (entry) => logs.push(entry),
        ...overrides,
    };
    return {
        deps,
        /** The default model mock; unused when a test overrides `extract`. */
        extract,
        logs,
    };
};

const post = (body: unknown, signal?: AbortSignal) =>
    new NextRequest("http://localhost/api/ai-autofill", {
        method: "POST",
        signal,
        body: typeof body === "string" ? body : JSON.stringify(body),
        headers: { "content-type": "application/json" },
    });

const validBody = () => ({ text: faker.lorem.paragraph() });

afterEach(() => {
    vi.restoreAllMocks();
});

describe("kill switch", () => {
    it("returns 404 before reading the body or calling the model", async () => {
        // Arrange
        const { deps, extract } = makeDeps({ isEnabled: () => false });
        const request = post(validBody());

        // Act
        const response = await handleAutofill(request, deps);

        // Assert
        expect(response.status).toBe(404);
        expect(request.bodyUsed).toBe(false);
        expect(extract).not.toHaveBeenCalled();
    });
});

describe("input guards", () => {
    it.each([
        ["empty text", { text: "" }, 400],
        ["invalid JSON", "{oops", 400],
        ["text over the limit", { text: "x".repeat(MAX_TEXT_CHARS + 1) }, 413],
    ])(
        "rejects %s with %i and never calls the model",
        async (_l, body, status) => {
            // Arrange
            const { deps, extract } = makeDeps();

            // Act
            const response = await handleAutofill(post(body), deps);

            // Assert
            expect(response.status).toBe(status);
            expect(extract).not.toHaveBeenCalled();
        }
    );
});

describe("rate and spend limits", () => {
    it("returns 429 with Retry-After before reading the body", async () => {
        // Arrange
        const { deps, extract } = makeDeps({
            rateLimit: () => ({
                allowed: false,
                remaining: 0,
                retryAfterSeconds: 42,
            }),
        });
        const request = post(validBody());

        // Act
        const response = await handleAutofill(request, deps);

        // Assert
        expect(response.status).toBe(429);
        expect(response.headers.get("Retry-After")).toBe("42");
        expect(await response.json()).toEqual({ error: "Too many requests" });
        expect(request.bodyUsed).toBe(false);
        expect(extract).not.toHaveBeenCalled();
    });

    it("rate-limits per caller key", async () => {
        // Arrange
        const clientKey = faker.internet.ipv4();
        const rateLimit = vi.fn(() => ({
            allowed: true,
            remaining: 1,
            retryAfterSeconds: 0,
        }));
        const { deps } = makeDeps({
            resolveCaller: () => ({ clientKey }),
            rateLimit,
        });

        // Act
        await handleAutofill(post(validBody()), deps);

        // Assert
        expect(rateLimit).toHaveBeenCalledWith(clientKey);
    });

    it("returns 429 once the daily cap is used up", async () => {
        // Arrange
        const { deps, extract } = makeDeps({
            dailyCap: createDailyCap(1, () => NOW),
        });

        // Act
        const first = await handleAutofill(post(validBody()), deps);
        const second = await handleAutofill(post(validBody()), deps);

        // Assert
        expect(first.status).toBe(200);
        expect(second.status).toBe(429);
        expect(await second.json()).toEqual({
            error: "Daily limit reached",
            code: DAILY_CAP_CODE,
        });
        expect(extract).toHaveBeenCalledTimes(1);
    });

    it("does not spend the daily cap on rejected input", async () => {
        // Arrange
        const { deps } = makeDeps({ dailyCap: createDailyCap(1, () => NOW) });

        // Act
        await handleAutofill(post({ text: "" }), deps);
        await handleAutofill(
            post({ text: "x".repeat(MAX_TEXT_CHARS + 1) }),
            deps
        );
        const valid = await handleAutofill(post(validBody()), deps);

        // Assert
        expect(valid.status).toBe(200);
    });
});

describe("extraction", () => {
    it("passes only the text and an abort signal to the model", async () => {
        // Arrange
        const { deps, extract } = makeDeps();
        const body = validBody();

        // Act
        const response = await handleAutofill(post(body), deps);

        // Assert
        expect(response.status).toBe(200);
        expect(await response.json()).toEqual(emptyResult);
        expect(extract).toHaveBeenCalledWith({
            text: body.text,
            signal: expect.any(AbortSignal),
        });
    });

    it("returns 504 when the model exceeds the time budget", async () => {
        // Arrange
        const hangUntilAborted: Extractor = ({ signal }) =>
            new Promise((_resolve, reject) => {
                signal.addEventListener("abort", () =>
                    reject(new DOMException("aborted", "AbortError"))
                );
            });
        const { deps, logs } = makeDeps({
            extract: hangUntilAborted,
            timeoutMs: 5,
        });

        // Act
        const response = await handleAutofill(post(validBody()), deps);

        // Assert
        expect(response.status).toBe(504);
        expect(logs).toEqual([
            expect.objectContaining({ outcome: "timeout", status: 504 }),
        ]);
    });

    it("returns 504 on time even if the model ignores the abort signal", async () => {
        // Arrange
        const ignoresSignal: Extractor = () => new Promise(() => {});
        const { deps } = makeDeps({ extract: ignoresSignal, timeoutMs: 5 });

        // Act
        const response = await handleAutofill(post(validBody()), deps);

        // Assert
        expect(response.status).toBe(504);
    });

    it("returns 502 when the model call fails", async () => {
        // Arrange
        const failing: Extractor = async () => {
            throw new TypeError("provider exploded");
        };
        const { deps, logs } = makeDeps({ extract: failing });

        // Act
        const response = await handleAutofill(post(validBody()), deps);

        // Assert
        expect(response.status).toBe(502);
        expect(logs).toEqual([
            expect.objectContaining({
                outcome: "error",
                errorName: "TypeError",
            }),
        ]);
    });

    it("logs validation_retry_failed when no answer was valid after the retry", async () => {
        // Arrange
        const failing: Extractor = async () => {
            throw new ValidationRetryFailedError();
        };
        const { deps, logs } = makeDeps({ extract: failing });

        // Act
        const response = await handleAutofill(post(validBody()), deps);

        // Assert
        expect(response.status).toBe(502);
        expect(logs).toEqual([
            expect.objectContaining({
                outcome: "validation_retry_failed",
                status: 502,
                errorName: "ValidationRetryFailedError",
            }),
        ]);
    });

    it("logs client_aborted, not timeout, when the caller goes away", async () => {
        // Arrange
        const caller = new AbortController();
        const hangUntilAborted: Extractor = ({ signal }) =>
            new Promise((_resolve, reject) => {
                signal.addEventListener("abort", () =>
                    reject(new DOMException("aborted", "AbortError"))
                );
                caller.abort();
            });
        const { deps, logs } = makeDeps({ extract: hangUntilAborted });

        // Act
        const response = await handleAutofill(
            post(validBody(), caller.signal),
            deps
        );

        // Assert
        expect(response.status).toBe(499);
        expect(logs).toEqual([
            expect.objectContaining({ outcome: "client_aborted", status: 499 }),
        ]);
    });
});

describe("privacy", () => {
    it("never writes the pasted text to logs or the console", async () => {
        // Arrange
        const sentinel = `SENTINEL-${faker.string.alphanumeric(24)}`;
        const text = `${faker.lorem.paragraph()} ${sentinel}`;
        const consoleSpies = (
            ["log", "info", "warn", "error", "debug"] as const
        ).map((method) =>
            vi.spyOn(console, method).mockImplementation(() => {})
        );
        const failing: Extractor = async ({ text: received }) => {
            throw new Error(received);
        };
        const ok = makeDeps();
        const failed = makeDeps({ extract: failing });

        // Act
        await handleAutofill(post({ text }), ok.deps);
        const errorResponse = await handleAutofill(post({ text }), failed.deps);

        // Assert
        const written = JSON.stringify([
            ok.logs,
            failed.logs,
            consoleSpies.map((spy) => spy.mock.calls),
            await errorResponse.json(),
        ]);
        expect(written).not.toContain(sentinel);
        expect(ok.logs).toEqual([
            expect.objectContaining({ textLength: Array.from(text).length }),
        ]);
    });

    it("logs no caller address", async () => {
        // Arrange
        const clientKey = faker.internet.ipv4();
        const { deps, logs } = makeDeps({
            resolveCaller: () => ({ clientKey }),
        });

        // Act
        await handleAutofill(post(validBody()), deps);
        await handleAutofill(post({ text: "" }), deps);

        // Assert
        expect(JSON.stringify(logs)).not.toContain(clientKey);
    });
});

describe("logging", () => {
    it.each([
        ["empty text", { text: "" }, "bad_request", 400, 0],
        ["invalid JSON", "{oops", "bad_request", 400, undefined],
        [
            "text over the limit",
            { text: "x".repeat(MAX_TEXT_CHARS + 1) },
            "payload_too_large",
            413,
            MAX_TEXT_CHARS + 1,
        ],
    ])(
        "logs %s as %s with its status and length",
        async (_label, body, outcome, status, textLength) => {
            // Arrange
            const { deps, logs } = makeDeps();

            // Act
            await handleAutofill(post(body), deps);

            // Assert
            expect(logs).toEqual([{ outcome, status, textLength }]);
        }
    );

    it("answers and logs a body that breaks mid-read, without the model", async () => {
        // Arrange
        const { deps, extract, logs } = makeDeps();
        const sentinel = `SENTINEL-${faker.string.alphanumeric(16)}`;
        const request = new NextRequest(
            new Request(
                "http://localhost/api/ai-autofill",
                streamInit(brokenBody(sentinel))
            )
        );

        // Act
        const response = await handleAutofill(request, deps);

        // Assert
        expect(response.status).toBe(400);
        expect(extract).not.toHaveBeenCalled();
        expect(logs).toEqual([
            { outcome: "bad_request", status: 400, errorName: "TypeError" },
        ]);
        expect(JSON.stringify(await response.json())).not.toContain(sentinel);
    });

    it("logs a per-caller rejection as rate_limited", async () => {
        // Arrange
        const { deps, logs } = makeDeps({
            rateLimit: () => ({
                allowed: false,
                remaining: 0,
                retryAfterSeconds: 1,
            }),
        });

        // Act
        await handleAutofill(post(validBody()), deps);

        // Assert
        expect(logs).toEqual([{ outcome: "rate_limited", status: 429 }]);
    });

    it("logs a spent daily cap as daily_cap", async () => {
        // Arrange
        const { deps, logs } = makeDeps({ dailyCap: createDailyCap(0) });
        const body = validBody();

        // Act
        await handleAutofill(post(body), deps);

        // Assert
        expect(logs).toEqual([
            {
                outcome: "daily_cap",
                status: 429,
                textLength: Array.from(body.text).length,
            },
        ]);
    });

    it("does not log the kill switch's 404", async () => {
        // Arrange
        const { deps, logs } = makeDeps({ isEnabled: () => false });

        // Act
        await handleAutofill(post(validBody()), deps);

        // Assert
        expect(logs).toEqual([]);
    });
});
