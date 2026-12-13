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
 * `AbortSignal.any` exists at runtime (Node ≥ 20.3; CI and Vercel run 22),
 * but the DOM typings of the pinned TypeScript 5.2 predate it.
 */
const anySignal = (signals: AbortSignal[]): AbortSignal =>
    (
        AbortSignal as typeof AbortSignal & {
            any: (signals: AbortSignal[]) => AbortSignal;
        }
    ).any(signals);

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
 * Runs `task` under a hard time budget. The task gets an `AbortSignal` to
 * cancel its own work, but the budget does not depend on it: a task that
 * ignores the signal still ends as `timeout` when the budget runs out.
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
    const signal =
        parentSignal === undefined
            ? budget.signal
            : anySignal([budget.signal, parentSignal]);

    try {
        const value = await Promise.race([task(signal), rejectOnAbort(signal)]);
        return { status: "ok", value };
    } catch (error) {
        return classifyFailure(error, budget.signal, parentSignal);
    } finally {
        clearTimeout(timer);
    }
};
