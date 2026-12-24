import { faker } from "@faker-js/faker";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { RequestErrorKind } from "../copy";
import { DAILY_CAP_CODE } from "../protocol";
import { EXTRACTION_TIMEOUT_MS } from "../server/limits";
import type { AutofillResult } from "../types";
import {
    AUTOFILL_ENDPOINT,
    REQUEST_TIMEOUT_MS,
    errorKindForStatus,
    isAutofillResultShape,
    parseRetryAfter,
    requestAutofill,
} from "./requestAutofill";

const autofillResult = (): AutofillResult => ({
    values: {
        "sender.name": faker.company.name(),
        "receiver.email": faker.internet.email(),
        "details.invoiceDate": faker.date.past().toISOString().slice(0, 10),
    },
    items: [
        {
            name: faker.commerce.productName(),
            description: faker.commerce.productDescription(),
            quantity: faker.number.int({ min: 1, max: 20 }),
            unitPrice: faker.number.float({
                min: 1,
                max: 1_000,
                fractionDigits: 2,
            }),
        },
    ],
    missingFields: ["details.invoiceNumber"],
    ambiguousFields: [],
    invalidFields: [
        { path: "items[1].unitPrice", reason: faker.lorem.sentence() },
    ],
});

const jsonResponse = (
    body: unknown,
    status = 200,
    headers: Record<string, string> = {}
): Response =>
    new Response(JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json", ...headers },
    });

const fetchReturning = (res: Response) =>
    vi.fn<typeof fetch>().mockResolvedValue(res);

afterEach(() => {
    vi.useRealTimers();
});

describe("requestAutofill", () => {
    it("posts the text unchanged as JSON", async () => {
        // Arrange
        const text = `  ${faker.lorem.paragraphs(2)}\n`;
        const fetchImpl = fetchReturning(jsonResponse(autofillResult()));

        // Act
        await requestAutofill(text, { fetchImpl });

        // Assert
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        const [url, init] = fetchImpl.mock.calls[0];
        expect(url).toBe(AUTOFILL_ENDPOINT);
        expect(init?.method).toBe("POST");
        expect(init?.headers).toEqual({ "Content-Type": "application/json" });
        expect(JSON.parse(String(init?.body))).toEqual({ text });
    });

    it("returns the served result on 200", async () => {
        // Arrange
        const result = autofillResult();
        const fetchImpl = fetchReturning(jsonResponse(result));

        // Act
        const response = await requestAutofill(faker.lorem.sentence(), {
            fetchImpl,
        });

        // Assert
        expect(response).toEqual({ ok: true, result });
    });

    it.each<[number, Record<string, string>, RequestErrorKind]>([
        [400, { error: "Request body is not valid JSON" }, "bad_request"],
        [404, { error: "Not found" }, "disabled"],
        [413, { error: "Text is longer than 12000 characters" }, "too_long"],
        [429, { error: "Too many requests" }, "rate_limited"],
        [
            429,
            { error: "Daily limit reached", code: DAILY_CAP_CODE },
            "daily_cap",
        ],
        [502, { error: "Extraction failed" }, "failed"],
        [504, { error: "Extraction timed out" }, "timeout"],
        [500, { error: "Internal Server Error" }, "failed"],
        [401, { error: "Unauthorized" }, "unavailable"],
        [403, { error: "Forbidden" }, "unavailable"],
        [405, { error: "Method Not Allowed" }, "unavailable"],
    ])("maps %d %j to %s", async (status, body, kind) => {
        // Arrange
        const fetchImpl = fetchReturning(jsonResponse(body, status));

        // Act
        const response = await requestAutofill(faker.lorem.sentence(), {
            fetchImpl,
        });

        // Assert
        expect(response).toMatchObject({ ok: false, kind });
    });

    it("never shows the server's error text", async () => {
        // Arrange
        const error = faker.lorem.sentence();
        const fetchImpl = fetchReturning(jsonResponse({ error }, 400));

        // Act
        const response = await requestAutofill(faker.lorem.sentence(), {
            fetchImpl,
        });

        // Assert
        expect(response.ok).toBe(false);
        if (response.ok) return;
        expect(response.message).not.toContain(error);
    });

    it("passes the rate limit's Retry-After on", async () => {
        // Arrange
        const seconds = faker.number.int({ min: 2, max: 60 });
        const fetchImpl = fetchReturning(
            jsonResponse({ error: "Too many requests" }, 429, {
                "Retry-After": String(seconds),
            })
        );

        // Act
        const response = await requestAutofill(faker.lorem.sentence(), {
            fetchImpl,
        });

        // Assert
        expect(response).toEqual({
            ok: false,
            kind: "rate_limited",
            message: `Too many requests. Try again in ${seconds} seconds.`,
            retryAfterSeconds: seconds,
        });
    });

    it("leaves out the wait of the daily cap", async () => {
        // Arrange
        const fetchImpl = fetchReturning(
            jsonResponse(
                { error: "Daily limit reached", code: DAILY_CAP_CODE },
                429,
                { "Retry-After": "3600" }
            )
        );

        // Act
        const response = await requestAutofill(faker.lorem.sentence(), {
            fetchImpl,
        });

        // Assert
        expect(response).not.toHaveProperty("retryAfterSeconds");
    });

    it("reports a 200 body that is not JSON as invalid_response", async () => {
        // Arrange
        const fetchImpl = fetchReturning(
            new Response("<!DOCTYPE html><title>Bad gateway</title>", {
                status: 200,
                headers: { "Content-Type": "text/html" },
            })
        );

        // Act
        const response = await requestAutofill(faker.lorem.sentence(), {
            fetchImpl,
        });

        // Assert
        expect(response).toMatchObject({ ok: false, kind: "invalid_response" });
    });

    it.each([null, 42, "text", [], {}, { values: {} }])(
        "reports a 200 JSON body %j that is not a result as invalid_response",
        async (body) => {
            // Arrange
            const fetchImpl = fetchReturning(jsonResponse(body));

            // Act
            const response = await requestAutofill(faker.lorem.sentence(), {
                fetchImpl,
            });

            // Assert
            expect(response).toMatchObject({
                ok: false,
                kind: "invalid_response",
            });
        }
    );

    it("maps an HTML error page by its status", async () => {
        // Arrange
        const fetchImpl = fetchReturning(
            new Response("<html>Gateway Timeout</html>", { status: 504 })
        );

        // Act
        const response = await requestAutofill(faker.lorem.sentence(), {
            fetchImpl,
        });

        // Assert
        expect(response).toMatchObject({ ok: false, kind: "timeout" });
    });

    it("reports a failed fetch as network", async () => {
        // Arrange
        const fetchImpl = vi
            .fn<typeof fetch>()
            .mockRejectedValue(new TypeError("Failed to fetch"));

        // Act
        const response = await requestAutofill(faker.lorem.sentence(), {
            fetchImpl,
        });

        // Assert
        expect(response).toMatchObject({ ok: false, kind: "network" });
    });

    it("reports a cancelled request as aborted", async () => {
        // Arrange
        const controller = new AbortController();
        const fetchImpl = vi.fn<typeof fetch>(async (_url, init) => {
            controller.abort();
            throw init?.signal?.reason;
        });

        // Act
        const response = await requestAutofill(faker.lorem.sentence(), {
            signal: controller.signal,
            fetchImpl,
        });

        // Assert
        expect(response).toMatchObject({ ok: false, kind: "aborted" });
    });

    it("reports a cancel while the body is read as aborted", async () => {
        // Arrange
        const controller = new AbortController();
        const res = jsonResponse(autofillResult());
        vi.spyOn(res, "json").mockImplementation(async () => {
            controller.abort();
            throw new DOMException("The operation was aborted.", "AbortError");
        });

        // Act
        const response = await requestAutofill(faker.lorem.sentence(), {
            signal: controller.signal,
            fetchImpl: fetchReturning(res),
        });

        // Assert
        expect(response).toMatchObject({ ok: false, kind: "aborted" });
    });

    it("ends a request that hangs as a timeout and cancels it", async () => {
        // Arrange
        vi.useFakeTimers();
        const fetchImpl = vi
            .fn<typeof fetch>()
            .mockReturnValue(new Promise(() => {}));
        const settled = vi.fn();

        // Act
        const pending = requestAutofill(faker.lorem.sentence(), { fetchImpl });
        void pending.then(settled);
        await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS - 1);
        const settledEarly = settled.mock.calls.length > 0;
        await vi.advanceTimersByTimeAsync(1);

        // Assert
        expect(settledEarly).toBe(false);
        expect(await pending).toMatchObject({ ok: false, kind: "timeout" });
        expect(fetchImpl.mock.calls[0][1]?.signal?.aborted).toBe(true);
    });

    it("times out a body that never ends, not only the headers", async () => {
        // Arrange
        vi.useFakeTimers();
        const res = jsonResponse(autofillResult());
        vi.spyOn(res, "json").mockReturnValue(new Promise(() => {}));

        // Act
        const pending = requestAutofill(faker.lorem.sentence(), {
            fetchImpl: fetchReturning(res),
        });
        await vi.advanceTimersByTimeAsync(REQUEST_TIMEOUT_MS);

        // Assert
        expect(await pending).toMatchObject({ ok: false, kind: "timeout" });
    });

    it("waits longer than the server's own time budget", () => {
        expect(REQUEST_TIMEOUT_MS).toBeGreaterThan(EXTRACTION_TIMEOUT_MS);
    });

    it("answers every error status with a message", async () => {
        // Arrange
        const statuses = faker.helpers.multiple(
            () => faker.number.int({ min: 400, max: 599 }),
            { count: 20 }
        );

        // Act
        const responses = await Promise.all(
            statuses.map((status) =>
                requestAutofill(faker.lorem.sentence(), {
                    fetchImpl: fetchReturning(jsonResponse({}, status)),
                })
            )
        );

        // Assert
        responses.forEach((response) => {
            expect(response.ok).toBe(false);
            if (response.ok) return;
            expect(response.message.trim()).not.toBe("");
        });
    });
});

describe("errorKindForStatus", () => {
    it.each([
        null,
        "text",
        {},
        { error: 42 },
        { error: "Daily limit reached" },
        { code: "rate_limited" },
        [DAILY_CAP_CODE],
    ])("reads a 429 with body %j as a rate limit", (body) => {
        // Arrange & Act
        const kind = errorKindForStatus(429, body);

        // Assert
        expect(kind).toBe("rate_limited");
    });
});

describe("parseRetryAfter", () => {
    it.each<[string | null, number | undefined]>([
        ["0", undefined],
        ["00", undefined],
        ["1", 1],
        ["60", 60],
        [" 30 ", 30],
        [null, undefined],
        ["", undefined],
        ["-5", undefined],
        ["1.5", undefined],
        ["soon", undefined],
        ["Wed, 21 Oct 2026 07:28:00 GMT", undefined],
    ])("%j → %s", (header, expected) => {
        // Arrange & Act
        const seconds = parseRetryAfter(header);

        // Assert
        expect(seconds).toBe(expected);
    });

    it("reads any positive whole number of seconds", () => {
        // Arrange
        const seconds = faker.number.int({ min: 1, max: 86_400 });

        // Act
        const parsed = parseRetryAfter(String(seconds));

        // Assert
        expect(parsed).toBe(seconds);
    });
});

describe("isAutofillResultShape", () => {
    it("accepts a served result", () => {
        // Arrange
        const result = autofillResult();

        // Act
        const accepted = isAutofillResultShape(result);

        // Assert
        expect(accepted).toBe(true);
    });

    it.each([
        "values",
        "items",
        "missingFields",
        "ambiguousFields",
        "invalidFields",
    ] as const)("rejects a result whose %s is missing or wrong", (key) => {
        // Arrange
        const missing: Record<string, unknown> = { ...autofillResult() };
        delete missing[key];
        const wrong = { ...autofillResult(), [key]: faker.lorem.word() };

        // Act
        const accepted = [missing, wrong].map(isAutofillResultShape);

        // Assert
        expect(accepted).toEqual([false, false]);
    });
});
