import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import type { RateLimitResult } from "@/lib/server/rateLimit";

import { DAILY_CAP_CODE } from "../protocol";
import { withTimeout } from "../timeout";
import type { TimedResult } from "../timeout";
import type { AutofillResult, Extractor } from "../types";
import type { CallerContext } from "./callerContext";
import { ValidationRetryFailedError } from "./errors";
import { readAutofillInput } from "./input";
import { secondsUntilNextUtcDay } from "./limits";
import type { DailyCap } from "./limits";

export type AutofillOutcome =
    | "ok"
    | "bad_request"
    | "payload_too_large"
    | "rate_limited"
    | "daily_cap"
    | "timeout"
    | "client_aborted"
    | "validation_retry_failed"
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
     * The caller's own abort signal, combined with the time budget so a
     * client that goes away cancels the model call and is logged as
     * `client_aborted` rather than `timeout`.
     */
    requestSignal?: AbortSignal;
}

const jsonError = (status: number, error: string): NextResponse =>
    NextResponse.json({ error }, { status });

/** A `429` body: the text for people, and a `code` for the client when set. */
interface TooManyRequestsBody {
    error: string;
    code?: typeof DAILY_CAP_CODE;
}

const tooManyRequests = (
    body: TooManyRequestsBody,
    retryAfterSeconds: number
): NextResponse =>
    NextResponse.json(body, {
        status: 429,
        headers: { "Retry-After": String(retryAfterSeconds) },
    });

/**
 * Not sent to anyone: the client has gone. A non-standard status (as nginx
 * uses it) keeps these apart from real answers in logs and metrics.
 */
const CLIENT_CLOSED_REQUEST = 499;

type ExtractionMetrics = Pick<AutofillLogEntry, "textLength" | "durationMs">;

/** A failed extraction: no valid answer after the retry, or anything else. */
const failureOutcome = (error: unknown): AutofillOutcome =>
    error instanceof ValidationRetryFailedError
        ? "validation_retry_failed"
        : "error";

/** Turns the timed extraction into the answer and its single log line. */
const respond = (
    result: TimedResult<AutofillResult>,
    metrics: ExtractionMetrics,
    log: AutofillDeps["log"]
): NextResponse => {
    if (result.status === "ok") {
        log({ outcome: "ok", status: 200, ...metrics });
        return NextResponse.json(result.value);
    }
    if (result.status === "timeout") {
        log({ outcome: "timeout", status: 504, ...metrics });
        return jsonError(504, "Extraction timed out");
    }
    if (result.status === "aborted") {
        log({
            outcome: "client_aborted",
            status: CLIENT_CLOSED_REQUEST,
            ...metrics,
        });
        return new NextResponse(null, { status: CLIENT_CLOSED_REQUEST });
    }
    const errorName =
        result.error instanceof Error ? result.error.name : "Unknown";
    log({
        outcome: failureOutcome(result.error),
        status: 502,
        errorName,
        ...metrics,
    });
    return jsonError(502, "Extraction failed");
};

/** Runs the model under the time budget and logs only metadata. */
const runExtraction = async (
    request: ExtractionRequest,
    deps: AutofillDeps
): Promise<NextResponse> => {
    const startedAt = deps.now().getTime();
    const result = await withTimeout(
        (signal) => deps.extract({ text: request.text, signal }),
        deps.timeoutMs,
        request.requestSignal
    );
    const metrics = {
        textLength: request.textLength,
        durationMs: deps.now().getTime() - startedAt,
    };
    return respond(result, metrics, deps.log);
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
        return tooManyRequests(
            { error: "Too many requests" },
            rate.retryAfterSeconds
        );
    }

    const input = await readAutofillInput(req);
    if (!input.ok) {
        deps.log({
            outcome: input.status === 413 ? "payload_too_large" : "bad_request",
            status: input.status,
            textLength: input.chars,
            errorName: input.errorName,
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
            { error: "Daily limit reached", code: DAILY_CAP_CODE },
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
