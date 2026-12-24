export type TimedResult<T> =
    | { status: "ok"; value: T }
    | { status: "timeout" }
    | { status: "aborted" }
    | { status: "error"; error: unknown };

/** Rejects once `signal` aborts (at once if it already has); never settles otherwise. */
const rejectOnAbort = (signal: AbortSignal): Promise<never> =>
    new Promise((_resolve, reject) => {
        if (signal.aborted) {
            reject(signal.reason);
            return;
        }
        signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
        });
    });

/**
 * Aborts `budget` when `parent` does (at once if it already has). Returns
 * the function that stops listening. `AbortSignal.any` would do the same,
 * but browsers only have it since 2023–2024, and this also runs there.
 */
const followAbort = (
    parent: AbortSignal | undefined,
    budget: AbortController
): (() => void) => {
    const abort = (): void => budget.abort(parent?.reason);
    if (parent?.aborted) abort();
    parent?.addEventListener("abort", abort, { once: true });
    return () => parent?.removeEventListener("abort", abort);
};

const classifyFailure = <T>(
    error: unknown,
    budget: AbortSignal,
    parentSignal: AbortSignal | undefined
): TimedResult<T> => {
    if (parentSignal?.aborted) return { status: "aborted" };
    if (budget.aborted) return { status: "timeout" };
    return { status: "error", error };
};

/**
 * Runs `task` under a hard time budget, on the server (the model call) and
 * in the browser (the request to the endpoint). The task gets an
 * `AbortSignal` to cancel its own work, but the budget does not depend on
 * it: a task that ignores the signal still ends as `timeout` when the
 * budget runs out.
 *
 * `parentSignal` (the caller's request) also cancels the task; that ends as
 * `aborted`, so a client that went away is not counted as a timeout. Only
 * these two signals count: an `AbortError` thrown by anything else is an
 * ordinary `error`.
 */
export const withTimeout = async <T>(
    task: (signal: AbortSignal) => Promise<T>,
    timeoutMs: number,
    parentSignal?: AbortSignal
): Promise<TimedResult<T>> => {
    const budget = new AbortController();
    const timer = setTimeout(() => budget.abort(), timeoutMs);
    const unfollow = followAbort(parentSignal, budget);

    try {
        const value = await Promise.race([
            task(budget.signal),
            rejectOnAbort(budget.signal),
        ]);
        return { status: "ok", value };
    } catch (error) {
        return classifyFailure(error, budget.signal, parentSignal);
    } finally {
        clearTimeout(timer);
        unfollow();
    }
};
