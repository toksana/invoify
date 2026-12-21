import { faker } from "@faker-js/faker";
import { NoObjectGeneratedError } from "ai";
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { emptyWire, item, validParty } from "../testing/wireFactory";
import type { AutofillResult, FieldIssue } from "../types";
import type { WireExtraction } from "../wireSchema";
import { ValidationRetryFailedError } from "./errors";
import { createExtractor, pickResult, retryFeedback } from "./extract";
import type { Attempt, Generate } from "./extract";
import { SYSTEM_PROMPT } from "./prompt";

const noObject = (cause?: Error): NoObjectGeneratedError =>
    new NoObjectGeneratedError({
        cause,
        response: {
            id: faker.string.uuid(),
            timestamp: new Date(),
            modelId: faker.lorem.word(),
        },
        usage: {
            inputTokens: undefined,
            inputTokenDetails: {
                noCacheTokens: undefined,
                cacheReadTokens: undefined,
                cacheWriteTokens: undefined,
            },
            outputTokens: undefined,
            outputTokenDetails: {
                textTokens: undefined,
                reasoningTokens: undefined,
            },
            totalTokens: undefined,
        },
        finishReason: "stop",
    });

/** A ZodError that names `items[0].quantity`, as the SDK would wrap it. */
const zodCause = (): Error => {
    const parsed = z
        .object({ items: z.array(z.object({ quantity: z.string() })) })
        .safeParse({ items: [{ quantity: 2 }] });
    if (parsed.success) throw new Error("expected a ZodError");
    return parsed.error;
};

const validWire = (): WireExtraction =>
    emptyWire({
        sender: validParty(),
        invoiceNumber: `INV-${faker.string.numeric(4)}`,
        items: [item()],
    });

/** "abc" is not an amount, so the shipping field comes back invalid. */
const wireWithInvalidField = (): WireExtraction =>
    emptyWire({ shipping: "abc" });

/** Answers in order; a value that is an Error is thrown instead. */
const scripted = (...answers: (WireExtraction | Error)[]) =>
    vi.fn<Generate>(async () => {
        const next = answers.shift();
        if (next === undefined) throw new Error("unexpected extra call");
        if (next instanceof Error) throw next;
        return next;
    });

const input = () => ({
    text: faker.lorem.paragraph(),
    signal: new AbortController().signal,
});

describe("createExtractor", () => {
    it("calls the model once when the first answer is valid", async () => {
        // Arrange
        const wire = validWire();
        const generate = scripted(wire);
        const extract = createExtractor({ generate });

        // Act
        const result = await extract(input());

        // Assert
        expect(generate).toHaveBeenCalledTimes(1);
        expect(result.values["sender.name"]).toBe(wire.sender.name);
        expect(result.invalidFields).toEqual([]);
    });

    it("sends the system prompt and the text in delimiters", async () => {
        // Arrange
        const generate = scripted(validWire());
        const request = input();

        // Act
        await createExtractor({ generate })(request);

        // Assert
        const [{ instructions, prompt }] = generate.mock.calls[0];
        expect(instructions).toBe(SYSTEM_PROMPT);
        expect(prompt).toContain(request.text);
    });

    it("does not retry for ambiguous or missing fields", async () => {
        // Arrange: "1.200" with no other number is ambiguous.
        const generate = scripted(emptyWire({ shipping: "1.200" }));

        // Act
        const result = await createExtractor({ generate })(input());

        // Assert
        expect(generate).toHaveBeenCalledTimes(1);
        expect(result.ambiguousFields.map(({ path }) => path)).toEqual([
            "details.shippingDetails.cost",
        ]);
    });

    it("retries once with the invalid fields as feedback", async () => {
        // Arrange
        const fixed = validWire();
        const generate = scripted(wireWithInvalidField(), fixed);

        // Act
        const result = await createExtractor({ generate })(input());

        // Assert
        expect(generate).toHaveBeenCalledTimes(2);
        const retryPrompt = generate.mock.calls[1][0].prompt;
        expect(retryPrompt).toContain("details.shippingDetails.cost");
        expect(result.values["sender.name"]).toBe(fixed.sender.name);
    });

    it("retries with the zod issues when no object was generated", async () => {
        // Arrange
        const generate = scripted(noObject(zodCause()), validWire());

        // Act
        await createExtractor({ generate })(input());

        // Assert
        expect(generate).toHaveBeenCalledTimes(2);
        expect(generate.mock.calls[1][0].prompt).toContain("items[0].quantity");
    });

    it("keeps the first answer when the retry produces no object", async () => {
        // Arrange
        const first = emptyWire({
            sender: validParty(),
            shipping: "abc",
        });
        const generate = scripted(first, noObject());

        // Act
        const result = await createExtractor({ generate })(input());

        // Assert
        expect(result.values["sender.name"]).toBe(first.sender.name);
        expect(result.invalidFields.map(({ path }) => path)).toEqual([
            "details.shippingDetails.cost",
        ]);
    });

    it("throws ValidationRetryFailedError when neither call produced an object", async () => {
        // Arrange
        const generate = scripted(noObject(), noObject());

        // Act
        const run = createExtractor({ generate })(input());

        // Assert
        await expect(run).rejects.toBeInstanceOf(ValidationRetryFailedError);
        expect(generate).toHaveBeenCalledTimes(2);
    });

    it("never calls the model more than twice", async () => {
        // Arrange
        const generate = scripted(
            wireWithInvalidField(),
            wireWithInvalidField(),
            validWire()
        );

        // Act
        const result = await createExtractor({ generate })(input());

        // Assert
        expect(generate).toHaveBeenCalledTimes(2);
        expect(result.invalidFields).toHaveLength(1);
    });

    it("does not ask to retry when the first answer needs none", async () => {
        // Arrange
        const generate = scripted(validWire());
        const allowRetry = vi.fn(() => true);

        // Act
        await createExtractor({ generate, allowRetry })(input());

        // Assert
        expect(allowRetry).not.toHaveBeenCalled();
    });

    it("keeps the first answer when the retry is refused", async () => {
        // Arrange
        const first = emptyWire({ sender: validParty(), shipping: "abc" });
        const generate = scripted(first, validWire());
        const allowRetry = vi.fn(() => false);

        // Act
        const result = await createExtractor({ generate, allowRetry })(input());

        // Assert
        expect(allowRetry).toHaveBeenCalledTimes(1);
        expect(generate).toHaveBeenCalledTimes(1);
        expect(result.values["sender.name"]).toBe(first.sender.name);
        expect(result.invalidFields.map(({ path }) => path)).toEqual([
            "details.shippingDetails.cost",
        ]);
    });

    it("throws ValidationRetryFailedError when the retry is refused after no object", async () => {
        // Arrange
        const generate = scripted(noObject(), validWire());

        // Act
        const run = createExtractor({ generate, allowRetry: () => false })(
            input()
        );

        // Assert
        await expect(run).rejects.toBeInstanceOf(ValidationRetryFailedError);
        expect(generate).toHaveBeenCalledTimes(1);
    });

    it("passes the same abort signal to every call", async () => {
        // Arrange
        const generate = scripted(noObject(), validWire());
        const request = input();

        // Act
        await createExtractor({ generate })(request);

        // Assert
        const signals = generate.mock.calls.map(([args]) => args.signal);
        expect(signals).toEqual([request.signal, request.signal]);
    });

    it("rethrows a provider error without retrying", async () => {
        // Arrange
        const providerError = new TypeError(faker.lorem.sentence());
        const generate = scripted(providerError, validWire());

        // Act
        const run = createExtractor({ generate })(input());

        // Assert
        await expect(run).rejects.toBe(providerError);
        expect(generate).toHaveBeenCalledTimes(1);
    });
});

const parsed = (overrides: Partial<AutofillResult> = {}): Attempt => ({
    status: "parsed",
    result: {
        values: { "sender.name": faker.company.name() },
        items: [],
        missingFields: [],
        ambiguousFields: [],
        invalidFields: [],
        ...overrides,
    },
});

const randomIssues = (): FieldIssue[] =>
    faker.helpers.multiple(
        () => ({ path: faker.lorem.word(), reason: faker.lorem.words() }),
        { count: { min: 1, max: 5 } }
    );

describe("retryFeedback", () => {
    it("is undefined for a parsed answer with no invalid fields", () => {
        // Arrange
        const attempt = parsed({ ambiguousFields: randomIssues() });

        // Act
        const feedback = retryFeedback(attempt);

        // Assert
        expect(feedback).toBeUndefined();
    });

    it("lists each invalid field", () => {
        // Arrange
        const issues = randomIssues();

        // Act
        const feedback = retryFeedback(parsed({ invalidFields: issues }));

        // Assert
        issues.forEach(({ path, reason }) =>
            expect(feedback).toContain(`${path}: ${reason}`)
        );
    });

    it("is never empty when no object was generated", () => {
        // Arrange
        const attempt: Attempt = { status: "no_object", error: noObject() };

        // Act
        const feedback = retryFeedback(attempt);

        // Assert
        expect(feedback?.trim()).not.toBe("");
    });
});

describe("pickResult", () => {
    it("prefers the retry when both parsed", () => {
        // Arrange
        const first = parsed();
        const retry = parsed();

        // Act
        const result = pickResult(first, retry);

        // Assert
        expect(result).toEqual(retry.status === "parsed" ? retry.result : null);
        expect(result).not.toBe(
            first.status === "parsed" ? first.result : null
        );
    });
});
