/**
 * Contract between the autofill endpoint and the panel.
 *
 * `values` holds only fields that passed validation; everything else is
 * reported in one of the three lists so the UI can say why a field was left
 * empty instead of silently dropping it.
 */
export interface InvalidField {
    path: string;
    reason: string;
}

export interface AutofillResult {
    values: Record<string, unknown>;
    items: Array<Record<string, unknown>>;
    missingFields: string[];
    ambiguousFields: string[];
    invalidFields: InvalidField[];
}

export interface ExtractInput {
    text: string;
    /**
     * Aborts when the time budget runs out. Pass it to the model call so the
     * provider request is cancelled; the handler answers 504 on time even if
     * the extractor ignores it, but the work would keep running.
     */
    signal: AbortSignal;
}

export type Extractor = (input: ExtractInput) => Promise<AutofillResult>;
