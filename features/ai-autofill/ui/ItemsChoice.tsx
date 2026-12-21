"use client";

import { Button } from "@/components/ui/button";

import type { ItemsMode } from "../applyToForm";
import { PANEL_COPY } from "../copy";

const OPTIONS: readonly { mode: ItemsMode; label: string }[] = [
    { mode: "replace", label: PANEL_COPY.replaceRows },
    { mode: "append", label: PANEL_COPY.appendRows },
];

export interface ItemsChoiceProps {
    /** `null` until the user picks: neither button is pressed. */
    mode: ItemsMode | null;
    onModeChange: (mode: ItemsMode) => void;
}

/**
 * Replace or Append, as two toggle buttons, neither pressed at first. Not radio inputs: Enter on an
 * input inside Invoify's form could submit the invoice.
 */
export const ItemsChoice = ({ mode, onModeChange }: ItemsChoiceProps) => (
    <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm">{PANEL_COPY.itemsQuestion}</legend>
        <div className="flex flex-wrap gap-2">
            {OPTIONS.map((option) => (
                <Button
                    key={option.mode}
                    type="button"
                    size="sm"
                    variant={option.mode === mode ? "default" : "outline"}
                    aria-pressed={option.mode === mode}
                    onClick={() => onModeChange(option.mode)}
                >
                    {option.label}
                </Button>
            ))}
        </div>
    </fieldset>
);
