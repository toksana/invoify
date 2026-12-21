import { useCallback, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";

import type { InvoiceType } from "@/types";

import { hasRealItems } from "../applyToForm";
import type { ItemsMode } from "../applyToForm";
import type { PanelState } from "./panelState";
import { useAiSuggested } from "./useAiSuggested";
import type { AiSuggested } from "./useAiSuggested";
import { useApplyAutofill } from "./useApplyAutofill";
import { useAutofillRequest } from "./useAutofillRequest";

export interface AutofillPanelModel {
    state: PanelState;
    text: string;
    setText: (text: string) => void;
    mode: ItemsMode;
    setMode: (mode: ItemsMode) => void;
    /** The preview has rows and the form already holds real ones. */
    askItemsMode: boolean;
    suggested: AiSuggested;
    submit: () => void;
    cancel: () => void;
    apply: () => void;
    discard: () => void;
    another: () => void;
}

/** Wires the request, apply and marks hooks for the panel's views. */
export const useAutofillPanel = (): AutofillPanelModel => {
    const request = useAutofillRequest();
    const applyAnswer = useApplyAutofill();
    const suggested = useAiSuggested();
    const [text, setText] = useState("");
    const [mode, setMode] = useState<ItemsMode>("replace");
    const { control } = useFormContext<InvoiceType>();
    const currentItems = useWatch({ control, name: "details.items" });
    const {
        state,
        submit: send,
        markApplied,
        markApplyFailed,
        reset,
    } = request;
    const { track } = suggested;

    const submit = useCallback(() => void send(text), [send, text]);

    const apply = useCallback(() => {
        if (state.status !== "preview") return;
        const outcome = applyAnswer(state.result, mode);
        if (!outcome.ok) return markApplyFailed();
        track(outcome.applied);
        markApplied(outcome.mapped);
    }, [applyAnswer, markApplied, markApplyFailed, mode, state, track]);

    const another = useCallback(() => {
        reset();
        setText("");
        setMode("replace");
    }, [reset]);

    const askItemsMode =
        state.status === "preview" &&
        state.mapped.items.length > 0 &&
        hasRealItems(currentItems);

    return {
        state,
        text,
        setText,
        mode,
        setMode,
        askItemsMode,
        suggested,
        submit,
        cancel: request.cancel,
        apply,
        discard: reset,
        another,
    };
};
