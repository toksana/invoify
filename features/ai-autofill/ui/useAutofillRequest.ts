import { useCallback, useEffect, useReducer, useState } from "react";
import { useFormContext } from "react-hook-form";

import type { InvoiceType } from "@/types";

import { requestAutofill } from "../client/requestAutofill";
import type { MappedAutofill } from "../mapper";
import { mapOptionsAt } from "./mapOptions";
import {
    INITIAL_PANEL_STATE,
    eventForResponse,
    panelReducer,
} from "./panelState";
import type { PanelState } from "./panelState";
import { createRequestSlot } from "./requestSlot";

export interface AutofillRequest {
    state: PanelState;
    /** Sends the text; a request still in flight is cancelled first. */
    submit: (text: string) => Promise<void>;
    /** Cancels the request in flight; the panel goes back to idle. */
    cancel: () => void;
    /** Records that the preview was applied, with what was written. */
    markApplied: (mapped: MappedAutofill) => void;
    /** Records that the apply failed and wrote nothing. */
    markApplyFailed: () => void;
    /** Drops any request and preview. */
    reset: () => void;
}

/**
 * The panel's request flow: `panelReducer` plus one request in flight,
 * cancelled when the panel unmounts. The answer is mapped against the
 * user's today and the form's invoice date at the moment it arrives.
 */
export const useAutofillRequest = (): AutofillRequest => {
    const { getValues } = useFormContext<InvoiceType>();
    const [state, dispatch] = useReducer(panelReducer, INITIAL_PANEL_STATE);
    const [slot] = useState(createRequestSlot);

    useEffect(() => slot.release, [slot]);

    const submit = useCallback(
        async (text: string) => {
            const signal = slot.start();
            dispatch({ type: "submit" });
            const response = await requestAutofill(text, { signal });
            if (!slot.settle(signal)) return;
            const options = mapOptionsAt(
                new Date(),
                getValues("details.invoiceDate")
            );
            dispatch(eventForResponse(response, options));
        },
        [getValues, slot]
    );

    const cancel = useCallback(() => slot.abort(), [slot]);
    const markApplied = useCallback(
        (mapped: MappedAutofill) => dispatch({ type: "applied", mapped }),
        []
    );
    const markApplyFailed = useCallback(
        () => dispatch({ type: "applyFailed" }),
        []
    );
    const reset = useCallback(() => {
        slot.release();
        dispatch({ type: "reset" });
    }, [slot]);

    return { state, submit, cancel, markApplied, markApplyFailed, reset };
};
