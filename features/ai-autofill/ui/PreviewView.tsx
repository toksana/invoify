"use client";

import { get, useFormContext, useWatch } from "react-hook-form";

import type { InvoiceType } from "@/types";

import type { MappedAutofill } from "../mapper";
import type { AutofillResult } from "../types";
import { issueGroups, summaryRows, withReplaced } from "./panelModel";
import { ResultPreview } from "./ResultPreview";
import type { AutofillPanelModel } from "./useAutofillPanel";

export interface PreviewViewProps {
    panel: AutofillPanelModel;
    mapped: MappedAutofill;
    result: AutofillResult;
}

/**
 * The preview against the form as it is now. It watches the whole form, so
 * "Replaces" stays right while the user types; a component of its own keeps
 * those renders to the time the preview is open.
 */
export const PreviewView = ({ panel, mapped, result }: PreviewViewProps) => {
    const { control } = useFormContext<InvoiceType>();
    const values = useWatch({ control });
    return (
        <ResultPreview
            rows={withReplaced(summaryRows(mapped), (path) =>
                get(values, path)
            )}
            items={mapped.items}
            groups={issueGroups(result)}
            askItemsMode={panel.askItemsMode}
            mode={panel.mode}
            onModeChange={panel.setMode}
            onApply={panel.apply}
            onDiscard={panel.discard}
        />
    );
};
