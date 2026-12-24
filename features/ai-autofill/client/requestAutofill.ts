import { COPY } from "../copy";
import type { RequestErrorKind } from "../copy";
import { DAILY_CAP_CODE } from "../protocol";
import { withTimeout } from "../timeout";
import type { AutofillResult } from "../types";

/**
 * Browser client for `POST /api/ai-autofill`.
 *
 * Never throws: every failure is a value the panel can show. A 200 body
 * that is not JSON (a host's HTML error page) or not shaped like an
 * `AutofillResult` is `invalid_response`. The shape check covers the
 * containers the mapper walks, not each field: the server validated those.
 */

export const AUTOFILL_ENDPOINT = "/api/ai-autofill";

/**
 * Longer than the route may run (`maxDuration`, 30 s), so the server's own
 * answer wins; this only ends a request that a proxy or host left hanging.
 */
export const REQUEST_TIMEOUT_MS = 35_000;

export type AutofillResponse =
    | { ok: true; result: AutofillResult }
    | {
          ok: false;
          kind: RequestErrorKind;
          message: string;
          /** Seconds to wait, when a rate limit sent `Retry-After`. */
          retryAfterSeconds?: number;
      };

export interface RequestAutofillOptions {
    /** Cancels the request, e.g. when the panel unmounts. */
    signal?: AbortSignal;
    /** Injected in tests; defaults to the global `fetch`. */
    fetchImpl?: typeof fetch;
}

const KIND_BY_STATUS: Readonly<Record<number, RequestErrorKind>> = {
    400: "bad_request",
    404: "disabled",
    413: "too_long",
    504: "timeout",
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const isDailyCapBody = (body: unknown): boolean =>
    isRecord(body) && body.code === DAILY_CAP_CODE;

const isClientError = (status: number): boolean =>
    status >= 400 && status < 500;

/**
 * Kind of a non-OK answer. Both limits answer 429; the daily cap is told
 * apart by the body's `code`. A 4xx the endpoint does not send itself (401
 * or 403 from deployment protection, 405) never reached the model, so it is
 * `unavailable`; any other status (500 from the host, 502) is `failed`.
 */
export const errorKindForStatus = (
    status: number,
    body: unknown
): RequestErrorKind => {
    if (status === 429) {
        return isDailyCapBody(body) ? "daily_cap" : "rate_limited";
    }
    return (
        KIND_BY_STATUS[status] ??
        (isClientError(status) ? "unavailable" : "failed")
    );
};

const WHOLE_SECONDS = /^\d+$/;

/**
 * `Retry-After` as a positive whole number of seconds, the only form the
 * endpoint sends. Zero, an HTTP date or anything else is `undefined`: the
 * panel then shows a generic wait instead of a wrong one.
 */
export const parseRetryAfter = (header: string | null): number | undefined => {
    const value = header?.trim() ?? "";
    const seconds = Number(value);
    return WHOLE_SECONDS.test(value) && seconds > 0 ? seconds : undefined;
};

const RESULT_LISTS = [
    "items",
    "missingFields",
    "ambiguousFields",
    "invalidFields",
] as const satisfies readonly (keyof AutofillResult)[];

/** The containers of an `AutofillResult`, which the mapper reads unchecked. */
export const isAutofillResultShape = (body: unknown): body is AutofillResult =>
    isRecord(body) &&
    isRecord(body.values) &&
    RESULT_LISTS.every((key) => Array.isArray(body[key]));

const failure = (
    kind: RequestErrorKind,
    retryAfterSeconds?: number
): AutofillResponse => ({
    ok: false,
    kind,
    message: COPY.requestError(kind, retryAfterSeconds),
    ...(retryAfterSeconds === undefined ? {} : { retryAfterSeconds }),
});

/** JSON body, or `undefined` when the body is not JSON. */
const readJson = async (res: Response): Promise<unknown> => {
    try {
        return await res.json();
    } catch (error) {
        if (error instanceof SyntaxError) return undefined;
        throw error;
    }
};

const failureFromResponse = async (
    res: Response
): Promise<AutofillResponse> => {
    const kind = errorKindForStatus(res.status, await readJson(res));
    const retryAfter =
        kind === "rate_limited"
            ? parseRetryAfter(res.headers.get("Retry-After"))
            : undefined;
    return failure(kind, retryAfter);
};

const resultFromResponse = async (res: Response): Promise<AutofillResponse> => {
    const body = await readJson(res);
    return isAutofillResultShape(body)
        ? { ok: true, result: body }
        : failure("invalid_response");
};

const sendText = async (
    text: string,
    fetchImpl: typeof fetch,
    signal: AbortSignal
): Promise<AutofillResponse> => {
    const res = await fetchImpl(AUTOFILL_ENDPOINT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
        signal,
    });
    return res.ok ? resultFromResponse(res) : failureFromResponse(res);
};

/** Sends the pasted text as is; the server owns the empty and length rules. */
export const requestAutofill = async (
    text: string,
    { signal, fetchImpl = fetch }: RequestAutofillOptions = {}
): Promise<AutofillResponse> => {
    const sent = await withTimeout(
        (budget) => sendText(text, fetchImpl, budget),
        REQUEST_TIMEOUT_MS,
        signal
    );
    if (sent.status === "ok") return sent.value;
    return failure(sent.status === "error" ? "network" : sent.status);
};
