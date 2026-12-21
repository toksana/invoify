import { COPY } from "./copy";
import type { CountBaseKind } from "./copy";
import { AUTOFILL_FIELDS } from "./fields";
import type { AutofillField } from "./fields";
import { isoToLocalDate } from "./localDate";
import { addDays, isRealIsoDate } from "./normalize/date";
import type {
    AutofillItem,
    AutofillResult,
    AutofillValues,
    Charge,
    DueDate,
} from "./types";

/**
 * Layer 3: pure value transfer from the endpoint's answer to Invoify form
 * paths. No parsing rules live here (layer 2 already applied them); the only
 * computation is the due date from a relative term and the line total.
 */

export type ChargeField =
    | "details.discountDetails.amount"
    | "details.taxDetails.amount"
    | "details.shippingDetails.cost";

/** Where Invoify keeps each charge's "amount" / "percentage" switch. */
export const CHARGE_TYPE_PATHS = {
    "details.discountDetails.amount": "details.discountDetails.amountType",
    "details.taxDetails.amount": "details.taxDetails.amountType",
    "details.shippingDetails.cost": "details.shippingDetails.costType",
} as const satisfies Record<ChargeField, string>;

type ChargeTypePath = (typeof CHARGE_TYPE_PATHS)[ChargeField];

export type FormPath = AutofillField | ChargeTypePath;

export interface FormEntry {
    path: FormPath;
    /** Dates are local-midnight `Date`s, as the date picker stores them. */
    value: string | number | Date;
}

/** One `details.items` row in the shape Invoify's form holds. */
export interface ItemRow {
    name: string;
    description: string;
    quantity: number;
    unitPrice: number;
    total: number;
}

export interface MappedAutofill {
    /**
     * Form writes in order. A charge's type comes right before its amount:
     * `ChargesContext` reads the type only in an effect keyed on the amount.
     * The order is not enough when the amount stays the same and only the
     * type changes: that effect does not run, and `calculateTotal` writes the
     * old type back. The layer that applies these writes must handle it.
     */
    entries: FormEntry[];
    items: ItemRow[];
    /** How a value was derived, shown next to it in the panel. */
    notes: Partial<Record<AutofillField, string>>;
}

export interface MapOptions {
    /** The user's calendar day (`YYYY-MM-DD`), see `localIsoDate`. */
    localToday: string;
    /**
     * The invoice date already in the form (`YYYY-MM-DD`), or `undefined`
     * when it is empty. A relative due term counts from it when the text
     * gives no invoice date.
     */
    formInvoiceDate: string | undefined;
}

const CHARGE_FIELDS: ReadonlySet<AutofillField> = new Set(
    Object.keys(CHARGE_TYPE_PATHS) as ChargeField[]
);

const isChargeField = (field: AutofillField): field is ChargeField =>
    CHARGE_FIELDS.has(field);

/**
 * Invoify's own line total (`SingleItem`: `(rate * quantity).toFixed(2)`),
 * as a number. The same formula matters: `Math.round(x * 100) / 100` differs
 * for fractional quantities (0.01 × 1.5 → 0.02, Invoify shows 0.01), and
 * `SingleItem` overwrites the row's total once step 2 mounts.
 */
export const lineTotal = (quantity: number, unitPrice: number): number =>
    Number((quantity * unitPrice).toFixed(2));

export const toItemRow = (item: AutofillItem): ItemRow => ({
    name: item.name,
    description: item.description,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    total: lineTotal(item.quantity, item.unitPrice),
});

const chargeEntries = (field: ChargeField, charge: Charge): FormEntry[] => [
    { path: CHARGE_TYPE_PATHS[field], value: charge.amountType },
    { path: field, value: charge.amount },
];

interface ResolvedDueDate {
    iso: string;
    note?: string;
}

/** The day a relative due term counts from, and where it came from. */
export interface CountBase {
    iso: string;
    kind: CountBaseKind;
}

/**
 * The invoice date from the text (the mapper writes it to the form), else
 * the one already in the form, else the user's today.
 */
export const countBase = (
    textInvoiceDate: string | undefined,
    { localToday, formInvoiceDate }: MapOptions
): CountBase => {
    if (textInvoiceDate !== undefined) {
        return { iso: textInvoiceDate, kind: "textInvoiceDate" };
    }
    if (formInvoiceDate !== undefined) {
        return { iso: formInvoiceDate, kind: "formInvoiceDate" };
    }
    return { iso: localToday, kind: "today" };
};

/**
 * A stated date before the form's invoice date. The server compares only
 * with an invoice date from the text, so this case reaches the client
 * unchecked; it is applied, with a note to check it.
 */
const isBeforeFormInvoiceDate = (iso: string, base: CountBase): boolean =>
    base.kind === "formInvoiceDate" && iso < base.iso;

/**
 * A stated date as is (with a note when it comes before the form's invoice
 * date); a relative term counted from `base`.
 */
export const resolveDueDate = (
    due: DueDate,
    base: CountBase
): ResolvedDueDate => {
    if (due.kind === "date") {
        return isBeforeFormInvoiceDate(due.iso, base)
            ? { iso: due.iso, note: COPY.dueBeforeFormInvoiceDate }
            : { iso: due.iso };
    }
    const { phrase, days } = due;
    return {
        iso: addDays(base.iso, days),
        note: COPY.dueDateNote({ phrase, days, base: base.kind }),
    };
};

interface FieldMapping {
    entries: FormEntry[];
    note?: string;
}

const dateEntries = (path: FormPath, iso: string | undefined): FormEntry[] =>
    iso === undefined ? [] : [{ path, value: isoToLocalDate(iso) }];

const dueDateMapping = (
    values: AutofillValues,
    options: MapOptions
): FieldMapping => {
    const due = values["details.dueDate"];
    if (due === undefined) return { entries: [] };
    const base = countBase(values["details.invoiceDate"], options);
    const { iso, note } = resolveDueDate(due, base);
    return { entries: dateEntries("details.dueDate", iso), note };
};

/** One field's form writes; every field kind has its own small mapping. */
const mapField = (
    field: AutofillField,
    values: AutofillValues,
    options: MapOptions
): FieldMapping => {
    if (isChargeField(field)) {
        const charge = values[field];
        return {
            entries: charge === undefined ? [] : chargeEntries(field, charge),
        };
    }
    if (field === "details.dueDate") return dueDateMapping(values, options);
    if (field === "details.invoiceDate") {
        return { entries: dateEntries(field, values[field]) };
    }
    const text = values[field];
    return {
        entries: text === undefined ? [] : [{ path: field, value: text }],
    };
};

/** Throws a `RangeError` naming the option that is not a real day. */
const assertRealDays = ({ localToday, formInvoiceDate }: MapOptions): void => {
    if (!isRealIsoDate(localToday)) {
        throw new RangeError(`localToday is not a real date: ${localToday}`);
    }
    if (formInvoiceDate !== undefined && !isRealIsoDate(formInvoiceDate)) {
        throw new RangeError(
            `formInvoiceDate is not a real date: ${formInvoiceDate}`
        );
    }
};

/**
 * Maps the endpoint's answer to form writes, in `AUTOFILL_FIELDS` order.
 * Throws a `RangeError` when a date in `options` is not a real `YYYY-MM-DD`.
 */
export const mapResult = (
    result: AutofillResult,
    options: MapOptions
): MappedAutofill => {
    assertRealDays(options);
    const mapped = AUTOFILL_FIELDS.map((field) => ({
        field,
        ...mapField(field, result.values, options),
    }));
    return {
        entries: mapped.flatMap(({ entries }) => entries),
        items: result.items.map(toItemRow),
        notes: Object.fromEntries(
            mapped.flatMap(({ field, note }) =>
                note === undefined ? [] : [[field, note]]
            )
        ),
    };
};
