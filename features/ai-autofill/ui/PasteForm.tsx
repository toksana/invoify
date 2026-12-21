"use client";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";

import { PANEL_COPY } from "../copy";
import { textStatus } from "./panelModel";

export interface PasteFormProps {
    text: string;
    onTextChange: (text: string) => void;
    onSubmit: () => void;
    onCancel: () => void;
    processing: boolean;
    error?: string;
}

const TEXT_ID = "ai-autofill-text";
const HINT_ID = "ai-autofill-text-hint";

/**
 * The textarea, counter, privacy notice and Extract button. Not a `<form>`:
 * the panel sits inside Invoify's invoice form, so every button is
 * `type="button"` and nothing here can submit the invoice.
 */
export const PasteForm = ({
    text,
    onTextChange,
    onSubmit,
    onCancel,
    processing,
    error,
}: PasteFormProps) => {
    const status = textStatus(text);
    return (
        <div className="flex flex-col gap-2">
            <Label htmlFor={TEXT_ID}>{PANEL_COPY.textLabel}</Label>
            <Textarea
                id={TEXT_ID}
                value={text}
                onChange={(event) => onTextChange(event.target.value)}
                placeholder={PANEL_COPY.placeholder}
                rows={6}
                disabled={processing}
                aria-describedby={HINT_ID}
                aria-invalid={status.overLimit}
            />
            <div
                id={HINT_ID}
                className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted-foreground"
            >
                <span>{PANEL_COPY.privacy}</span>
                <span
                    className={cn(
                        "tabular-nums",
                        status.overLimit && "text-destructive"
                    )}
                >
                    {PANEL_COPY.counter(status.chars, status.max)}
                </span>
            </div>
            {status.overLimit && (
                <p className="text-xs text-destructive">
                    {PANEL_COPY.tooLong(status.max)}
                </p>
            )}
            {error !== undefined && (
                <p role="alert" className="text-sm text-destructive">
                    {error}
                </p>
            )}
            <div className="flex gap-2">
                <Button
                    type="button"
                    size="sm"
                    onClick={onSubmit}
                    disabled={processing || !status.canSubmit}
                >
                    {processing ? PANEL_COPY.processing : PANEL_COPY.extract}
                </Button>
                {processing && (
                    <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={onCancel}
                    >
                        {PANEL_COPY.cancel}
                    </Button>
                )}
            </div>
        </div>
    );
};
