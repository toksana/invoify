import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import type { RateLimitResult } from "@/lib/server/rateLimit";

import type { Extractor } from "../types";
import type { CallerContext } from "./callerContext";
import { readAutofillInput } from "./input";
import { secondsUntilNextUtcDay } from "./limits";
import type { DailyCap } from "./limits";
import { withTimeout } from "./timeout";

export type AutofillOutcome =
    | "ok"
    | "bad_request"
    | "payload_too_large"
    | "rate_limited"
    | "daily_cap"
    | "timeout"
    | "error";

/**
 * Everything a log line may carry. There is deliberately no field for the
 * pasted text, the model output or the caller's address: logs hold only
 * outcomes, lengths and timings.
 */
export interface AutofillLogEntry {
    outcome: AutofillOutcome;
    status: number;
    /** Code points in the pasted text, when the body got that far. */
    textLength?: number;
    durationMs?: number;
    errorName?: string;
}

export interface AutofillDeps {
    isEnabled: () => boolean;
    resolveCaller: (req: NextRequest) => CallerContext;
    rateLimit: (clientKey: string) => RateLimitResult;
    dailyCap: DailyCap;
    extract: Extractor;
    now: () => Date;
    timeoutMs: number;
    log: (entry: AutofillLogEntry) => void;
}

interface ExtractionRequest {
    text: string;
    textLength: number;
    /**
     * The caller's own abort signal. Not used yet: slice 5 combines it with
     * the time budget (`AbortSignal.any`) and logs `client_aborted` apart
     * from `timeout`.
     */
    requestSignal?: AbortSignal;
}

const jsonError = (status: number, error: string): NextResponse =>
    NextResponse.json({ error }, { status });

const tooManyRequests = (error: string, retryAfterSeconds: number) =>
    NextResponse.json(
        { error },
        { status: 429, headers: { "Retry-After": String(retryAfterSeconds) } }
    );

/** Runs the model under the time budget and logs only metadata. */
const runExtraction = async (
    request: ExtractionRequest,
    deps: AutofillDeps
): Promise<NextResponse> => {
    const startedAt = deps.now().getTime();
    const result = await withTimeout(
        (signal) => deps.extract({ text: request.text, signal }),
        deps.timeoutMs
    );
    const logged = {
        textLength: request.textLength,
        durationMs: deps.now().getTime() - startedAt,
    };

    if (result.status === "ok") {
        deps.log({ outcome: "ok", status: 200, ...logged });
        return NextResponse.json(result.value);
    }
    if (result.status === "timeout") {
        deps.log({ outcome: "timeout", status: 504, ...logged });
        return jsonError(504, "Extraction timed out");
    }
    const errorName =
        result.error instanceof Error ? result.error.name : "Unknown";
    deps.log({ outcome: "error", status: 502, errorName, ...logged });
    return jsonError(502, "Extraction failed");
};

/**
 * POST /api/ai-autofill. Order matters: the kill switch answers before the
 * body is read; the per-caller rate limit runs before parsing; the global
 * daily (spend) cap is consumed only by valid input that will reach the model.
 * Every answer except the kill switch's 404 is logged.
 */
export const handleAutofill = async (
    req: NextRequest,
    deps: AutofillDeps
): Promise<NextResponse> => {
    if (!deps.isEnabled()) return jsonError(404, "Not found");

    const caller = deps.resolveCaller(req);
    const rate = deps.rateLimit(caller.clientKey);
    if (!rate.allowed) {
        deps.log({ outcome: "rate_limited", status: 429 });
        return tooManyRequests("Too many requests", rate.retryAfterSeconds);
    }

    const input = await readAutofillInput(req);
    if (!input.ok) {
        deps.log({
            outcome: input.status === 413 ? "payload_too_large" : "bad_request",
            status: input.status,
            textLength: input.chars,
        });
        return jsonError(input.status, input.error);
    }

    if (!deps.dailyCap.tryConsume()) {
        deps.log({
            outcome: "daily_cap",
            status: 429,
            textLength: input.chars,
        });
        return tooManyRequests(
            "Daily limit reached",
            secondsUntilNextUtcDay(deps.now())
        );
    }

    return runExtraction(
        {
            text: input.text,
            textLength: input.chars,
            requestSignal: req.signal,
        },
        deps
    );
};
