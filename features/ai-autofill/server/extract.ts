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

/** The first answer (its valid fields survive); throws when it has no object. */
const firstOrFail = (first: Attempt): AutofillResult => {
    if (first.status === "parsed") return first.result;
    throw new ValidationRetryFailedError();
};

/**
 * The retry's answer when it parsed, else the first one; throws when
 * neither produced an object.
 */
export const pickResult = (first: Attempt, retry: Attempt): AutofillResult =>
    retry.status === "parsed" ? retry.result : firstOrFail(first);

export interface ExtractorDeps {
    generate: Generate;
    /**
     * Asked only when a retry is needed, right before that second model
     * call; false skips it and the first answer stands. Production wiring
     * counts the retry against the daily cap here, so the cap counts model
     * calls, not requests.
     */
    allowRetry?: () => boolean;
}

const ALWAYS = (): boolean => true;

/** The model extractor: one call and at most one validation retry. */
export const createExtractor =
    ({ generate, allowRetry = ALWAYS }: ExtractorDeps): Extractor =>
    async ({ text, signal }) => {
        const first = await runAttempt({ generate, text, signal });
        const feedback = retryFeedback(first);
        if (feedback === undefined && first.status === "parsed") {
            return first.result;
        }
        if (!allowRetry()) return firstOrFail(first);
        const retry = await runAttempt({
            generate,
            text,
            signal,
            feedback,
        });
        return pickResult(first, retry);
    };
