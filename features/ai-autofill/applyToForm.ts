import { CHARGE_TYPE_PATHS, mapResult } from "./mapper";
import type {
    ChargeField,
    FormPath,
    ItemRow,
    MapOptions,
    MappedAutofill,
} from "./mapper";
import type { AutofillResult, Charge } from "./types";

/**
 * Layer 4: writes the mapper's output into Invoify's form.
 *
 * Line items go in with one `setValue("details.items", rows)`: the wizard
 * unmounts inactive steps, and `useFieldArray` lives in `Items.tsx`.
 */

/** What happens to the rows already in the form. */
export type ItemsMode = "replace" | "append";

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === "object" && value !== null && !Array.isArray(value);

const isBlankText = (value: unknown): boolean =>
    value === undefined ||
    value === null ||
    (typeof value === "string" && value.trim() === "");

/** Inputs may hold numbers as strings (`"0"`, `""`) after an edit. */
const isZero = (value: unknown): boolean =>
    value === undefined ||
    value === null ||
    ((typeof value === "number" || typeof value === "string") &&
        Number(value) === 0);

/**
 * A row the user never filled: Invoify's default row and the one "Add item"
 * appends (`name` / `description` empty, quantity and price 0). Anything
 * that is not an object is no row either.
 */
export const isBlankRow = (row: unknown): boolean =>
    !isRecord(row) ||
    (isBlankText(row.name) &&
        isBlankText(row.description) &&
        isZero(row.quantity) &&
        isZero(row.unitPrice));

const realRows = (current: unknown): unknown[] =>
    Array.isArray(current) ? current.filter((row) => !isBlankRow(row)) : [];

/** The panel asks "Replace or Append?" only when this is true. */
export const hasRealItems = (current: unknown): boolean =>
    realRows(current).length > 0;

/** Current rows that stay in the form, in their order. */
export const keptRows = (current: unknown, mode: ItemsMode): unknown[] =>
    mode === "append" ? realRows(current) : [];

/**
 * The `details.items` value to write, or `undefined` to leave the rows
 * alone. With no new rows nothing is written in either mode, so "Replace"
 * never wipes the user's rows for an answer without items. Append drops
 * blank rows: a leftover empty row would fail Invoify's `ItemSchema`.
 */
export const itemsToWrite = (
    current: unknown,
    incoming: readonly ItemRow[],
    mode: ItemsMode
): unknown[] | undefined =>
    incoming.length === 0
        ? undefined
        : [...keptRows(current, mode), ...incoming];

export const ITEMS_PATH = "details.items";

export type WritePath = FormPath | typeof ITEMS_PATH;

export interface SetValueOptions {
    shouldDirty: boolean;
    shouldValidate: boolean;
}

/** The slice of RHF's form the adapter uses (`useFormContext()` fits). */
export interface FormPort {
    setValue(path: WritePath, value: unknown, options: SetValueOptions): void;
    getValues(path: typeof ITEMS_PATH): unknown;
}

/**
 * Sets `ChargesContext`'s type state (`setDiscountType`, …). Its effect
 * reads the form's type only when the amount changes; without this, a new
 * type with the same amount is lost when `calculateTotal` writes the old
 * state back.
 */
export type SetChargeType = (
    field: ChargeField,
    type: Charge["amountType"]
) => void;

export interface ApplyTarget {
    form: FormPort;
    setChargeType: SetChargeType;
}

export interface Write {
    path: WritePath;
    value: unknown;
}

export interface WritePlan {
    writes: Write[];
    /** Index of the first new row in the written `details.items`. */
    itemsStart: number;
}

/**
 * Path → value of what the user sees filled by the AI: scalar fields and
 * the parts of the new rows. Charge types (no input of their own) and the
 * user's own rows are never in it.
 */
export type AppliedMap = ReadonlyMap<string, unknown>;

const WRITE_OPTIONS: SetValueOptions = {
    shouldDirty: true,
    shouldValidate: true,
};

const ITEM_PARTS = ["name", "description", "quantity", "unitPrice"] as const;

const CHARGE_FIELD_BY_TYPE_PATH: ReadonlyMap<string, ChargeField> = new Map(
    (Object.keys(CHARGE_TYPE_PATHS) as ChargeField[]).map((field) => [
        CHARGE_TYPE_PATHS[field],
        field,
    ])
);

const isAmountType = (value: unknown): value is Charge["amountType"] =>
    value === "amount" || value === "percentage";

/** Every write in order: the mapper's entries, then the rows, if any. */
export const planWrites = (
    mapped: MappedAutofill,
    currentItems: unknown,
    mode: ItemsMode
): WritePlan => {
    const rows = itemsToWrite(currentItems, mapped.items, mode);
    return {
        writes:
            rows === undefined
                ? [...mapped.entries]
                : [...mapped.entries, { path: ITEMS_PATH, value: rows }],
        itemsStart: keptRows(currentItems, mode).length,
    };
};

const itemEntries = (
    items: readonly ItemRow[],
    start: number
): [string, unknown][] =>
    items.flatMap((row, index) =>
        ITEM_PARTS.filter((part) => row[part] !== "").map(
            (part): [string, unknown] => [
                `${ITEMS_PATH}[${start + index}].${part}`,
                row[part],
            ]
        )
    );

export const appliedMap = (
    mapped: MappedAutofill,
    itemsStart: number
): AppliedMap =>
    new Map([
        ...mapped.entries
            .filter(({ path }) => !CHARGE_FIELD_BY_TYPE_PATH.has(path))
            .map(({ path, value }): [string, unknown] => [path, value]),
        ...itemEntries(mapped.items, itemsStart),
    ]);

const syncChargeType = (write: Write, setChargeType: SetChargeType): void => {
    const field = CHARGE_FIELD_BY_TYPE_PATH.get(write.path);
    if (field !== undefined && isAmountType(write.value)) {
        setChargeType(field, write.value);
    }
};

/**
 * Writes the mapped answer. The plan and the returned map are worked out
 * before the first `setValue`, so a bad answer throws before anything is
 * written. A charge's type state is set right after its type, before its
 * amount.
 */
export const applyToForm = (
    { form, setChargeType }: ApplyTarget,
    mapped: MappedAutofill,
    mode: ItemsMode
): AppliedMap => {
    const plan = planWrites(mapped, form.getValues(ITEMS_PATH), mode);
    const applied = appliedMap(mapped, plan.itemsStart);
    plan.writes.forEach((write) => {
        form.setValue(write.path, write.value, WRITE_OPTIONS);
        syncChargeType(write, setChargeType);
    });
    return applied;
};

export type SafeApplyResult =
    | { ok: true; applied: AppliedMap; mapped: MappedAutofill }
    | { ok: false; errorName: string };

/**
 * `mapResult` + `applyToForm` that never throws. Everything that can throw
 * on a bad answer (`mapResult`'s `RangeError`, a wrong shape) runs before
 * the first write, so a failure leaves the form untouched. Only the error's
 * name comes back: its message may quote pasted values. On success the
 * mapping it wrote comes back too, for the panel's "Filled by AI" list.
 */
export const safeApplyAutofill = (
    target: ApplyTarget,
    result: AutofillResult,
    mapOptions: MapOptions,
    mode: ItemsMode
): SafeApplyResult => {
    try {
        const mapped = mapResult(result, mapOptions);
        return {
            ok: true,
            applied: applyToForm(target, mapped, mode),
            mapped,
        };
    } catch (error) {
        if (error instanceof Error) return { ok: false, errorName: error.name };
        return { ok: false, errorName: "UnknownError" };
    }
};

/** Inputs hold numbers as strings once the user types in them. */
const sameValue = (applied: unknown, current: unknown): boolean => {
    if (applied instanceof Date) {
        return (
            current instanceof Date && current.getTime() === applied.getTime()
        );
    }
    if (typeof applied === "number" && typeof current === "string") {
        return current.trim() !== "" && Number(current) === applied;
    }
    return Object.is(applied, current);
};

/** The applied paths whose form value is still the one the AI wrote. */
export const stillSuggested = (
    applied: AppliedMap,
    readValue: (path: string) => unknown
): string[] =>
    [...applied].flatMap(([path, value]) =>
        sameValue(value, readValue(path)) ? [path] : []
    );
