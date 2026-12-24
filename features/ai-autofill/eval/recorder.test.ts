import { faker } from "@faker-js/faker";
import { NoObjectGeneratedError } from "ai";
import type { LanguageModelUsage } from "ai";
import { describe, expect, it } from "vitest";

import { emptyWire } from "../testing/wireFactory";
import { createRecorder } from "./recorder";

const usage = (): LanguageModelUsage => {
    const inputTokens = faker.number.int({ min: 1, max: 5000 });
    const outputTokens = faker.number.int({ min: 1, max: 2000 });
    return {
        inputTokens,
        inputTokenDetails: {
            noCacheTokens: inputTokens,
            cacheReadTokens: undefined,
            cacheWriteTokens: undefined,
        },
        outputTokens,
        outputTokenDetails: {
            textTokens: outputTokens,
            reasoningTokens: undefined,
        },
        totalTokens: inputTokens + outputTokens,
    };
};

const args = () => ({
    instructions: faker.lorem.sentence(),
    prompt: faker.lorem.sentence(),
    signal: new AbortController().signal,
});

describe("createRecorder", () => {
    it("passes the answer through and keeps it with its usage", async () => {
        const output = emptyWire({ invoiceNumber: faker.string.numeric(5) });
        const spent = usage();
        const recorder = createRecorder(async () => ({ output, usage: spent }));

        const returned = await recorder.generate(args());

        expect(returned).toBe(output);
        expect(recorder.calls).toEqual([
            {
                output,
                inputTokens: spent.inputTokens,
                outputTokens: spent.outputTokens,
            },
        ]);
    });

    it("records the usage of an answer the schema rejected, then rethrows", async () => {
        const spent = usage();
        const error = new NoObjectGeneratedError({
            response: {
                id: faker.string.uuid(),
                timestamp: new Date(),
                modelId: faker.lorem.word(),
            },
            usage: spent,
            finishReason: "stop",
        });
        const recorder = createRecorder(async () => {
            throw error;
        });

        const call = recorder.generate(args());

        await expect(call).rejects.toBe(error);
        expect(recorder.calls).toEqual([
            {
                output: null,
                inputTokens: spent.inputTokens,
                outputTokens: spent.outputTokens,
            },
        ]);
    });

    it("rethrows any other error without counting a call", async () => {
        const error = new Error(faker.lorem.sentence());
        const recorder = createRecorder(async () => {
            throw error;
        });

        const call = recorder.generate(args());

        await expect(call).rejects.toBe(error);
        expect(recorder.calls).toEqual([]);
    });
});
