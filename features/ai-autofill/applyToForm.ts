import type { ItemRow } from "./mapper";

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
