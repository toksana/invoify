"use client";

import { PANEL_COPY } from "../copy";
import type { SummaryRow } from "./panelModel";

export interface SummaryListProps {
    rows: readonly SummaryRow[];
    /** Rows on another step get an "On <step>" button; omit to hide it. */
    activeStep?: number;
    onGoToStep?: (step: number) => void;
}

const isElsewhere = (row: SummaryRow, activeStep: number | undefined) =>
    activeStep !== undefined &&
    row.step !== undefined &&
    row.step !== activeStep;

/** Label, value and note of each filled field, as a definition list. */
export const SummaryList = ({
    rows,
    activeStep,
    onGoToStep,
}: SummaryListProps) => (
    <dl className="grid grid-cols-[minmax(0,10rem)_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
        {rows.map((row) => (
            <div key={row.path} className="contents">
                <dt className="truncate text-muted-foreground">{row.label}</dt>
                <dd className="min-w-0 break-words">
                    {row.value}
                    {row.note !== undefined && (
                        <span className="block text-xs text-muted-foreground">
                            {row.note}
                        </span>
                    )}
                    {row.replaces !== undefined && (
                        <span className="block text-xs text-muted-foreground">
                            {PANEL_COPY.replaces(row.replaces)}
                        </span>
                    )}
                    {isElsewhere(row, activeStep) &&
                        row.step !== undefined &&
                        row.stepLabel !== undefined && (
                            <StepLink
                                step={row.step}
                                label={row.stepLabel}
                                onGoToStep={onGoToStep}
                            />
                        )}
                </dd>
            </div>
        ))}
    </dl>
);

interface StepLinkProps {
    step: number;
    label: string;
    onGoToStep?: (step: number) => void;
}

const StepLink = ({ step, label, onGoToStep }: StepLinkProps) => (
    <button
        type="button"
        className="block text-xs text-primary underline-offset-2 hover:underline"
        onClick={() => onGoToStep?.(step)}
    >
        {PANEL_COPY.onStep(label)}
    </button>
);
