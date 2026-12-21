"use client";

import { ChevronDown, Sparkles } from "lucide-react";

import { cn } from "@/lib/utils";

import { PANEL_COPY } from "../copy";

export interface PanelHeaderProps {
    open: boolean;
    onToggle: () => void;
    bodyId: string;
    /** Fields still marked; shown while the panel is closed. */
    markedCount: number;
}

/** The bar that opens and closes the panel. */
export const PanelHeader = ({
    open,
    onToggle,
    bodyId,
    markedCount,
}: PanelHeaderProps) => (
    <button
        type="button"
        className="flex w-full items-center gap-2 px-3 py-2 text-start text-sm font-medium"
        aria-expanded={open}
        aria-controls={bodyId}
        onClick={onToggle}
    >
        <Sparkles className="h-4 w-4 shrink-0 text-primary" aria-hidden />
        <span className="flex-1">{PANEL_COPY.title}</span>
        {!open && markedCount > 0 && (
            <span className="text-xs font-normal text-muted-foreground">
                {PANEL_COPY.filledCount(markedCount)}
            </span>
        )}
        <ChevronDown
            className={cn(
                "h-4 w-4 shrink-0 transition-transform",
                open && "rotate-180"
            )}
            aria-hidden
        />
    </button>
);
