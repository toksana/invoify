import type { AutofillResponse } from "../client/requestAutofill";
import { COPY } from "../copy";
import { mapResult } from "../mapper";
import type { MapOptions, MappedAutofill } from "../mapper";
import type { AutofillResult } from "../types";

/**
 * The panel's flow as a pure reducer:
 * idle → processing → preview → applied, or → error from processing (a
 * failed request) or from preview (a failed apply).
 * Nothing reaches the form before the user applies a preview.
 */

export type PanelState =
    | { status: "idle" }
    | { status: "processing" }
    | { status: "preview"; result: AutofillResult; mapped: MappedAutofill }
    | { status: "error"; message: string }
    | { status: "applied"; result: AutofillResult; mapped: MappedAutofill };

export type PanelEvent =
    | { type: "submit" }
    | { type: "answer"; result: AutofillResult; mapped: MappedAutofill }
    | { type: "failed"; message: string }
    | { type: "aborted" }
    /** `mapped` is what the apply wrote, which may differ from the preview. */
    | { type: "applied"; mapped: MappedAutofill }
    /** The apply threw before writing anything; the form is unchanged. */
    | { type: "applyFailed" }
    | { type: "reset" };

export const INITIAL_PANEL_STATE: PanelState = { status: "idle" };

/**
 * The event for an endpoint answer. The answer is mapped here, for the
 * preview; an answer that cannot be mapped is an unexpected answer, not a
 * crash. A cancelled request is not an error: the panel goes back to idle.
 */
export const eventForResponse = (
    response: AutofillResponse,
    mapOptions: MapOptions
): PanelEvent => {
    if (!response.ok) {
        return response.kind === "aborted"
            ? { type: "aborted" }
            : { type: "failed", message: response.message };
    }
    try {
        const mapped = mapResult(response.result, mapOptions);
        return { type: "answer", result: response.result, mapped };
    } catch {
        // The error is not shown or logged: its message may quote the answer.
        return {
            type: "failed",
            message: COPY.requestError("invalid_response"),
        };
    }
};

/** What `processing` turns into; a late answer after it is ignored. */
const settle = (state: PanelState, event: PanelEvent): PanelState => {
    if (state.status !== "processing") return state;
    switch (event.type) {
        case "answer":
            return {
                status: "preview",
                result: event.result,
                mapped: event.mapped,
            };
        case "failed":
            return { status: "error", message: event.message };
        case "aborted":
            return INITIAL_PANEL_STATE;
        default:
            return state;
    }
};

export const panelReducer = (
    state: PanelState,
    event: PanelEvent
): PanelState => {
    switch (event.type) {
        case "submit":
            return state.status === "processing"
                ? state
                : { status: "processing" };
        case "applied":
            return state.status === "preview"
                ? {
                      status: "applied",
                      result: state.result,
                      mapped: event.mapped,
                  }
                : state;
        case "applyFailed":
            return state.status === "preview"
                ? { status: "error", message: COPY.applyFailed }
                : state;
        case "reset":
            return INITIAL_PANEL_STATE;
        default:
            return settle(state, event);
    }
};
