"use client";

import { Button } from "@/components/ui/button";

import { PANEL_COPY } from "../copy";
import { IssueLists } from "./IssueLists";
import type { IssueGroups, SummaryRow } from "./panelModel";
import { SummaryList } from "./SummaryList";

export interface AppliedViewProps {
    /** Rows still holding the AI's value. */
    rows: readonly SummaryRow[];
    /** Form rows still holding a part the AI wrote. */
    itemCount: number;
    groups: IssueGroups;
    activeStep: number;
    onGoToStep: (step: number) => void;
    onAnother: () => void;
}

/** "Filled by AI" after an apply, with links to fields on other steps. */
export const AppliedView = ({
    rows,
    itemCount,
    groups,
    activeStep,
    onGoToStep,
    onAnother,
}: AppliedViewProps) => (
    <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-2">
            <p className="text-sm font-medium">{PANEL_COPY.filledByAi}</p>
            {rows.length === 0 && itemCount === 0 ? (
                <p className="text-sm text-muted-foreground">
                    {PANEL_COPY.allEdited}
                </p>
            ) : (
                <SummaryList
                    rows={rows}
                    activeStep={activeStep}
                    onGoToStep={onGoToStep}
                />
            )}
            {itemCount > 0 && (
                <p className="text-sm">{PANEL_COPY.lineItems(itemCount)}</p>
            )}
        </div>
        <IssueLists groups={groups} />
        <div>
            <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onAnother}
            >
                {PANEL_COPY.another}
            </Button>
        </div>
    </div>
);
