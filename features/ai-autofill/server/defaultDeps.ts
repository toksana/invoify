import { rateLimit } from "@/lib/server/rateLimit";

import { isAiAutofillEnabledServer } from "../flags";
import type { Extractor } from "../types";
import { resolveCallerContext } from "./callerContext";
import type { AutofillDeps } from "./handler";
import {
    DAILY_REQUEST_CAP,
    EXTRACTION_TIMEOUT_MS,
    RATE_LIMIT_REQUESTS,
    RATE_LIMIT_WINDOW_MS,
    createDailyCap,
} from "./limits";

/** Prefix keeps these buckets apart from the email endpoint's. */
const RATE_KEY_PREFIX = "ai-autofill:";

/** Production wiring; tests build their own `AutofillDeps`. */
export const createDefaultDeps = (extract: Extractor): AutofillDeps => ({
    isEnabled: isAiAutofillEnabledServer,
    resolveCaller: resolveCallerContext,
    rateLimit: (clientKey) =>
        rateLimit(
            `${RATE_KEY_PREFIX}${clientKey}`,
            RATE_LIMIT_REQUESTS,
            RATE_LIMIT_WINDOW_MS
        ),
    dailyCap: createDailyCap(DAILY_REQUEST_CAP),
    extract,
    now: () => new Date(),
    timeoutMs: EXTRACTION_TIMEOUT_MS,
    log: (entry) => console.info("[ai-autofill]", JSON.stringify(entry)),
});
