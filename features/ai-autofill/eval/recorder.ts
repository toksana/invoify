import { NoObjectGeneratedError } from "ai";

import type { Generate, GenerateArgs } from "../server/extract";
import type { ModelAnswer } from "../server/modelGenerate";
import type { WireExtraction } from "../wireSchema";
import type { TokenCount } from "./cost";

/** One model call; `output` is null when it matched no schema. */
export interface CallRecord extends TokenCount {
    output: WireExtraction | null;
}

export interface Recorder {
    generate: Generate;
    /** Filled as calls finish; a call that failed otherwise is not in it. */
    calls: readonly CallRecord[];
}

/**
 * Wraps the model call so the production extractor runs unchanged while
 * the eval sees each call's raw answer and usage, including the usage of
 * an answer the schema rejected (it is billed too).
 */
export const createRecorder = (
    call: (args: GenerateArgs) => Promise<ModelAnswer>
): Recorder => {
    const calls: CallRecord[] = [];
    const record = (
        output: WireExtraction | null,
        usage: Partial<TokenCount> | undefined
    ): void => {
        calls.push({
            output,
            inputTokens: usage?.inputTokens,
            outputTokens: usage?.outputTokens,
        });
    };

    return {
        calls,
        generate: async (args) => {
            try {
                const { output, usage } = await call(args);
                record(output, usage);
                return output;
            } catch (error) {
                if (NoObjectGeneratedError.isInstance(error)) {
                    record(null, error.usage);
                }
                throw error;
            }
        },
    };
};
