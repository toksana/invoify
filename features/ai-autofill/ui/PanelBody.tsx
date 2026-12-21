"use client";

import { AppliedView } from "./AppliedView";
import {
    issueGroups,
    markedItemCount,
    markedRows,
    summaryRows,
} from "./panelModel";
import { PasteForm } from "./PasteForm";
import { ResultPreview } from "./ResultPreview";
import type { AutofillPanelModel } from "./useAutofillPanel";

export interface PanelBodyProps {
    panel: AutofillPanelModel;
    activeStep: number;
    onGoToStep: (step: number) => void;
}

/** The view for the panel's current state. */
export const PanelBody = ({
    panel,
    activeStep,
    onGoToStep,
}: PanelBodyProps) => {
    const { state } = panel;
    if (state.status === "preview") {
        return (
            <ResultPreview
                rows={summaryRows(state.mapped)}
                items={state.mapped.items}
                groups={issueGroups(state.result)}
                askItemsMode={panel.askItemsMode}
                mode={panel.mode}
                onModeChange={panel.setMode}
                onApply={panel.apply}
                onDiscard={panel.discard}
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
