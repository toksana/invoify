"use client";

import { Button } from "@/components/ui/button";

import type { ItemsMode } from "../applyToForm";
import { PANEL_COPY } from "../copy";
import type { ItemRow } from "../mapper";
import { IssueLists } from "./IssueLists";
import { ItemsChoice } from "./ItemsChoice";
import { ItemsPreview } from "./ItemsPreview";
import type { IssueGroups, SummaryRow } from "./panelModel";
import { SummaryList } from "./SummaryList";

export interface ResultPreviewProps {
    rows: readonly SummaryRow[];
    items: readonly ItemRow[];
    groups: IssueGroups;
    /** Ask Replace / Append: the form has real rows and the answer has some. */
    askItemsMode: boolean;
    /** The user's Replace / Append choice; `null` until they make one. */
    mode: ItemsMode | null;
    onModeChange: (mode: ItemsMode) => void;
    onApply: () => void;
    onDiscard: () => void;
}

/** What Apply will write, and why other fields stay empty. */
export const ResultPreview = ({
    rows,
    items,
    groups,
    askItemsMode,
    mode,
    onModeChange,
    onApply,
    onDiscard,
}: ResultPreviewProps) => {
    const canApply = rows.length > 0 || items.length > 0;
    const awaitingChoice = askItemsMode && mode === null;
    return (
        <div className="flex flex-col gap-4">
            {canApply ? (
                <div className="flex flex-col gap-2">
                    <p className="text-sm font-medium">{PANEL_COPY.willFill}</p>
                    <SummaryList rows={rows} />
                    <ItemsPreview items={items} />
                </div>
            ) : (
                <p className="text-sm">{PANEL_COPY.nothingToFill}</p>
            )}
            <IssueLists groups={groups} />
            {askItemsMode && (
                <ItemsChoice mode={mode} onModeChange={onModeChange} />
            )}
            {canApply && awaitingChoice && (
                <p className="text-xs text-muted-foreground">
                    {PANEL_COPY.chooseItemsMode}
                </p>
            )}
            <div className="flex gap-2">
                {canApply && (
                    <Button
                        type="button"
                        size="sm"
                        onClick={onApply}
                        disabled={awaitingChoice}
                    >
                        {PANEL_COPY.apply}
                    </Button>
                )}
                <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={onDiscard}
                >
                    {canApply ? PANEL_COPY.discard : PANEL_COPY.retry}
                </Button>
            </div>
        </div>
    );
};
