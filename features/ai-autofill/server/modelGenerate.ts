import { anthropic } from "@ai-sdk/anthropic";
import { Output, generateText } from "ai";

import { wireSchema } from "../wireSchema";
import type { Generate } from "./extract";

export const DEFAULT_MODEL = "claude-haiku-5-5";

/** `AI_AUTOFILL_MODEL` when set to a non-blank value, else the default. */
export const resolveModelId = (configured: string | undefined): string => {
    const id = configured?.trim() ?? "";
    return id === "" ? DEFAULT_MODEL : id;
};

/**
 * Anthropic's native structured output allows at most 16 nullable (union)
 * parameters and the wire schema has 28, so the schema goes through the
 * SDK's JSON tool instead. The answer is then not constrained by the API,
 * but the SDK still validates it, and a mismatch takes the single retry.
 */
const PROVIDER_OPTIONS = {
    anthropic: { structuredOutputMode: "jsonTool" },
} as const;

/**
 * Production model call. SDK transport retries are off (`maxRetries: 0`):
 * the extractor owns the single retry, so the time budget stays predictable.
 */
export const modelGenerate: Generate = async ({
    instructions,
    prompt,
    signal,
}) => {
    const result = await generateText({
        model: anthropic(resolveModelId(process.env.AI_AUTOFILL_MODEL)),
        output: Output.object({ schema: wireSchema }),
        instructions,
        prompt,
        abortSignal: signal,
        maxRetries: 0,
        providerOptions: PROVIDER_OPTIONS,
    });
    return result.output;
};
