import { NoObjectGeneratedError } from "ai";

import { toAutofillResult } from "../schema";
import type { AutofillResult, Extractor } from "../types";
import type { WireExtraction } from "../wireSchema";
import { ValidationRetryFailedError } from "./errors";
import {
    SYSTEM_PROMPT,
    buildPrompt,
    formatIssues,
    formatNoObject,
} from "./prompt";

export interface GenerateArgs {
    instructions: string;
    prompt: string;
    signal: AbortSignal;
}

/**
 * One structured-output model call. Injected so the retry logic is tested
 * without a provider; rejects with `NoObjectGeneratedError` when the answer
 * does not match the wire schema.
 */
export type Generate = (args: GenerateArgs) => Promise<WireExtraction>;

export type Attempt =
    | { status: "parsed"; result: AutofillResult }
    | { status: "no_object"; error: NoObjectGeneratedError };

interface AttemptInput {
    generate: Generate;
    text: string;
    signal: AbortSignal;
    feedback?: string;
}

/** One model call; any error other than "no object" is rethrown as is. */
const runAttempt = async ({
    generate,
    text,
    signal,
    feedback,
}: AttemptInput): Promise<Attempt> => {
    try {
        const wire = await generate({
            instructions: SYSTEM_PROMPT,
            prompt: buildPrompt(text, feedback),
            signal,
        });
        return { status: "parsed", result: toAutofillResult(wire) };
    } catch (error) {
        if (NoObjectGeneratedError.isInstance(error)) {
            return { status: "no_object", error };
        }
        throw error;
    }
};

/**
 * Feedback for the retry, or undefined when the answer needs none. Ambiguous and
 * missing fields are correct answers, so only invalid values or an
 * unreadable object ask for a second call.
 */
export const retryFeedback = (attempt: Attempt): string | undefined => {
    if (attempt.status === "no_object") return formatNoObject(attempt.error);
    const { invalidFields } = attempt.result;
    return invalidFields.length > 0 ? formatIssues(invalidFields) : undefined;
};

/**
 * The retry's answer when it parsed, else the first one (its valid fields
 * survive); throws when neither produced an object.
 */
export const pickResult = (first: Attempt, retry: Attempt): AutofillResult => {
    if (retry.status === "parsed") return retry.result;
    if (first.status === "parsed") return first.result;
    throw new ValidationRetryFailedError();
};

/** The model extractor: one call and at most one validation retry. */
export const createExtractor =
    ({ generate }: { generate: Generate }): Extractor =>
    async ({ text, signal }) => {
        const first = await runAttempt({ generate, text, signal });
        const feedback = retryFeedback(first);
        if (feedback === undefined && first.status === "parsed") {
            return first.result;
        }
        const retry = await runAttempt({
            generate,
            text,
            signal,
            feedback,
        });
        return pickResult(first, retry);
    };
