/**
 * Holds the panel's one request in flight. Starting a new request aborts
 * the old one, and only the latest request's answer may settle the panel:
 * a slow answer to an old request is dropped.
 */
export interface RequestSlot {
    /** Aborts the request in flight, if any, and starts a new one. */
    start: () => AbortSignal;
    /**
     * True once for the latest request's answer, which then leaves the
     * slot; false for any older or released request.
     */
    settle: (signal: AbortSignal) => boolean;
    /** Cancels the latest request; its "aborted" answer still settles. */
    abort: () => void;
    /** Cancels the latest request and drops it: its answer never settles. */
    release: () => void;
}

export const createRequestSlot = (): RequestSlot => {
    let controller: AbortController | null = null;
    return {
        start: () => {
            controller?.abort();
            controller = new AbortController();
            return controller.signal;
        },
        settle: (signal) => {
            if (controller?.signal !== signal) return false;
            controller = null;
            return true;
        },
        abort: () => controller?.abort(),
        release: () => {
            controller?.abort();
            controller = null;
        },
    };
};
