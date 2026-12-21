import { rateLimit } from "@/lib/server/rateLimit";

import { isAiAutofillEnabledServer } from "../flags";
import { resolveCallerContext } from "./callerContext";
import { createExtractor } from "./extract";
import type { Generate } from "./extract";
import type { AutofillDeps } from "./handler";
import {
    DAILY_MODEL_CALL_CAP,
    EXTRACTION_TIMEOUT_MS,
    RATE_LIMIT_REQUESTS,
    RATE_LIMIT_WINDOW_MS,
    createDailyCap,
} from "./limits";

/** Prefix keeps these buckets apart from the email endpoint's. */
const RATE_KEY_PREFIX = "ai-autofill:";

/**
 * Production wiring; tests build their own `AutofillDeps`. One daily cap
 * serves both model calls: the handler takes a unit before the first, the
 * extractor before the retry.
 */
export const createDefaultDeps = (generate: Generate): AutofillDeps => {
    const dailyCap = createDailyCap(DAILY_MODEL_CALL_CAP);
    return {
        isEnabled: isAiAutofillEnabledServer,
        resolveCaller: resolveCallerContext,
        rateLimit: (clientKey) =>
            rateLimit(
                `${RATE_KEY_PREFIX}${clientKey}`,
                RATE_LIMIT_REQUESTS,
                RATE_LIMIT_WINDOW_MS
            ),
        dailyCap,
        extract: createExtractor({ generate, allowRetry: dailyCap.tryConsume }),
        now: () => new Date(),
        timeoutMs: EXTRACTION_TIMEOUT_MS,
        log: (entry) => console.info("[ai-autofill]", JSON.stringify(entry)),
    };
};
