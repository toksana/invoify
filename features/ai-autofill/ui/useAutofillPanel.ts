import { useCallback, useState } from "react";
import { useFormContext, useWatch } from "react-hook-form";

import type { InvoiceType } from "@/types";

import { hasRealItems } from "../applyToForm";
import type { ItemsMode } from "../applyToForm";
import { itemsModeToApply } from "./panelModel";
import type { PanelState } from "./panelState";
import { useAiSuggested } from "./useAiSuggested";
import type { AiSuggested } from "./useAiSuggested";
import { useApplyAutofill } from "./useApplyAutofill";
import { useAutofillRequest } from "./useAutofillRequest";

export interface AutofillPanelModel {
    state: PanelState;
    text: string;
    setText: (text: string) => void;
    /** The user's Replace / Append choice; `null` until they make one. */
    mode: ItemsMode | null;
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
    const [mode, setMode] = useState<ItemsMode | null>(null);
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

    const askItemsMode =
        state.status === "preview" &&
        state.mapped.items.length > 0 &&
        hasRealItems(currentItems);

    /** Each new answer asks for its own Replace / Append choice. */
    const submit = useCallback(() => {
        setMode(null);
        void send(text);
    }, [send, text]);

    const apply = useCallback(() => {
        if (state.status !== "preview") return;
        const itemsMode = itemsModeToApply(askItemsMode, mode);
        if (itemsMode === null) return;
        const outcome = applyAnswer(state.result, itemsMode);
        if (!outcome.ok) return markApplyFailed();
        track(outcome.applied);
        markApplied(outcome.mapped);
    }, [
        applyAnswer,
        askItemsMode,
        markApplied,
        markApplyFailed,
        mode,
        state,
        track,
    ]);

    const another = useCallback(() => {
        reset();
        setText("");
        setMode(null);
    }, [reset]);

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
