export type TimedResult<T> =
    | { status: "ok"; value: T }
    | { status: "timeout" }
    | { status: "error"; error: unknown };

/** Rejects once `signal` aborts; never settles otherwise. */
const rejectOnAbort = (signal: AbortSignal): Promise<never> =>
    new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(signal.reason), {
            once: true,
        });
    });

/**
 * Runs `task` under a hard time budget. The task gets an `AbortSignal` to
 * cancel its own work, but the budget does not depend on it: a task that
 * ignores the signal still ends as `timeout` when the budget runs out.
 *
 * Only our own timer counts as a timeout; an `AbortError` thrown by anything
 * else is an ordinary `error`.
 */
export const withTimeout = async <T>(
    task: (signal: AbortSignal) => Promise<T>,
    timeoutMs: number
): Promise<TimedResult<T>> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
        const value = await Promise.race([
            task(controller.signal),
            rejectOnAbort(controller.signal),
        ]);
        return { status: "ok", value };
    } catch (error) {
        return controller.signal.aborted
            ? { status: "timeout" }
            : { status: "error", error };
    } finally {
        clearTimeout(timer);
    }
};
