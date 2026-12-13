import type { AutofillField } from "./fields";
import type { DueDate } from "./normalize/date";

export type { DueDate } from "./normalize/date";

/**
 * Contract between the autofill endpoint and the panel.
 *
 * `values` holds only fields that passed validation, keyed by Invoify form
 * path; everything else is reported in one of the three lists so the UI can
 * say why a field was left empty instead of silently dropping it.
 */
export interface FieldIssue {
    /**
     * Form path of a field (`sender.email`), or `items[i].<part>` for a line
     * item, i being its position in the text. An item path is never a form
     * path: a rejected item does not reach the form.
     */
    path: string;
    reason: string;
}

export interface Charge {
    amount: number;
    amountType: "amount" | "percentage";
}

type TextField = Exclude<
    AutofillField,
    | "details.invoiceDate"
    | "details.dueDate"
    | "details.discountDetails.amount"
    | "details.taxDetails.amount"
    | "details.shippingDetails.cost"
>;

export type AutofillValues = Partial<Record<TextField, string>> & {
    /** `YYYY-MM-DD`. */
    "details.invoiceDate"?: string;
    /** A relative term is turned into a date by the client. */
    "details.dueDate"?: DueDate;
    "details.discountDetails.amount"?: Charge;
    "details.taxDetails.amount"?: Charge;
    "details.shippingDetails.cost"?: Charge;
};

/** A line item where every required part passed validation. */
export interface AutofillItem {
    name: string;
    description: string;
    quantity: number;
    unitPrice: number;
}

export interface AutofillResult {
    values: AutofillValues;
    items: AutofillItem[];
    missingFields: AutofillField[];
    ambiguousFields: FieldIssue[];
    invalidFields: FieldIssue[];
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
