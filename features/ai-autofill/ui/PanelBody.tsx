"use client";

import { PANEL_COPY } from "../copy";
import { AppliedView } from "./AppliedView";
import { FocusRegion } from "./FocusRegion";
import {
    issueGroups,
    markedItemCount,
    markedRows,
    summaryRows,
} from "./panelModel";
import { PasteForm } from "./PasteForm";
import { PreviewView } from "./PreviewView";
import type { PanelState } from "./panelState";
import type { AutofillPanelModel } from "./useAutofillPanel";

export interface PanelBodyProps {
    panel: AutofillPanelModel;
    activeStep: number;
    onGoToStep: (step: number) => void;
}

/** The view for the panel's current state. */
const PanelView = ({ panel, activeStep, onGoToStep }: PanelBodyProps) => {
    const { state } = panel;
    if (state.status === "preview") {
        return (
            <PreviewView
                panel={panel}
                mapped={state.mapped}
                result={state.result}
            />
        );
    }
    if (state.status === "applied") {
        const { paths } = panel.suggested;
        return (
            <AppliedView
                rows={markedRows(summaryRows(state.mapped), paths)}
                itemCount={markedItemCount(paths)}
                groups={issueGroups(state.result)}
                activeStep={activeStep}
                onGoToStep={onGoToStep}
                onAnother={panel.another}
            />
        );
    }
    return (
        <PasteForm
            text={panel.text}
            onTextChange={panel.setText}
            onSubmit={panel.submit}
            onCancel={panel.cancel}
            processing={state.status === "processing"}
            error={state.status === "error" ? state.message : undefined}
        />
    );
};

interface ViewIdentity {
    key: string;
    label: string;
}

const PASTE_VIEW: ViewIdentity = { key: "paste", label: PANEL_COPY.title };
const PREVIEW_VIEW: ViewIdentity = {
    key: "preview",
    label: PANEL_COPY.willFill,
};
const APPLIED_VIEW: ViewIdentity = {
    key: "applied",
    label: PANEL_COPY.filledByAi,
};

/** Idle, processing and error are one view: the paste form stays mounted. */
const viewOf = (status: PanelState["status"]): ViewIdentity => {
    if (status === "preview") return PREVIEW_VIEW;
    return status === "applied" ? APPLIED_VIEW : PASTE_VIEW;
};

/** The current view; a change of view keeps the keyboard focus in it. */
export const PanelBody = (props: PanelBodyProps) => {
    const { key, label } = viewOf(props.panel.state.status);
    return (
        <FocusRegion key={key} label={label}>
            <PanelView {...props} />
        </FocusRegion>
    );
};
