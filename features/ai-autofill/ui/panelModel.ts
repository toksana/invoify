import { WIZARD_STEPS } from "@/lib/wizardSteps";

import type { ItemsMode } from "../applyToForm";
import { COPY, STEP_LABELS } from "../copy";
import { localIsoDate } from "../localDate";
import { CHARGE_TYPE_PATHS } from "../mapper";
import type { ChargeField, FormEntry, MappedAutofill } from "../mapper";
import { MAX_TEXT_CHARS, countChars } from "../protocol";
import type { AutofillResult, FieldIssue } from "../types";

/**
 * What the panel shows, worked out without React: the rows of "Will be
 * filled" / "Filled by AI", the issue lists, the wizard step of each field
 * and the state of the pasted text.
 */

export interface SummaryRow {
    path: string;
    label: string;
    value: string;
    /** How the value was derived ("Computed from "Net 30": …"). */
    note?: string;
    /** What the form holds now, when applying would overwrite it. */
    replaces?: string;
    /** Wizard step that holds the field; `undefined` if none does. */
    step: number | undefined;
    stepLabel: string | undefined;
}

export interface IssueRow {
    path: string;
    label: string;
    /** The server's reason; `undefined` for a missing field. */
    reason?: string;
}

export interface IssueGroups {
    missing: IssueRow[];
    ambiguous: IssueRow[];
    invalid: IssueRow[];
}

export interface TextStatus {
    chars: number;
    max: number;
    empty: boolean;
    overLimit: boolean;
    canSubmit: boolean;
}

const startsWithPath = (path: string, prefix: string): boolean =>
    path === prefix ||
    path.startsWith(`${prefix}.`) ||
    path.startsWith(`${prefix}[`);

/**
 * The wizard step whose error paths cover `path`, by Invoify's own step
 * list, so the panel can say where a field is when its step is not shown.
 */
export const stepOfPath = (path: string): number | undefined =>
    WIZARD_STEPS.find((step) =>
        step.errorPaths.some((prefix) => startsWithPath(path, prefix))
    )?.id;

const CHARGE_TYPE_PATH_SET: ReadonlySet<string> = new Set(
    Object.values(CHARGE_TYPE_PATHS)
);

const isChargeField = (path: string): path is ChargeField =>
    Object.hasOwn(CHARGE_TYPE_PATHS, path);

const formatValue = (value: FormEntry["value"]): string =>
    value instanceof Date ? localIsoDate(value) : String(value);

/** "10%" for a percentage charge, the plain amount otherwise. */
const chargeText = (
    entry: FormEntry,
    entries: readonly FormEntry[]
): string => {
    const amount = formatValue(entry.value);
    if (!isChargeField(entry.path)) return amount;
    const typePath = CHARGE_TYPE_PATHS[entry.path];
    const type = entries.find(({ path }) => path === typePath)?.value;
    return type === "percentage" ? `${amount}%` : amount;
};

const withStep = (path: string) => {
    const step = stepOfPath(path);
    return {
        step,
        stepLabel: step === undefined ? undefined : STEP_LABELS[step],
    };
};

/**
 * One row per scalar field the answer fills, in form order. A charge's type
 * is shown with its amount, not as a row of its own.
 */
export const summaryRows = (mapped: MappedAutofill): SummaryRow[] => {
    const notes: Partial<Record<string, string>> = mapped.notes;
    return mapped.entries
        .filter(({ path }) => !CHARGE_TYPE_PATH_SET.has(path))
        .map((entry) => {
            const note = notes[entry.path];
            return {
                path: entry.path,
                label: COPY.fieldLabel(entry.path),
                value: chargeText(entry, mapped.entries),
                ...(note === undefined ? {} : { note }),
                ...withStep(entry.path),
            };
        });
};

/** The form's current value at a path, whatever it holds. */
export type ReadValue = (path: string) => unknown;

/** The user's value as the preview shows it; "" when the field is empty. */
const currentText = (value: unknown): string => {
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? "" : localIsoDate(value);
    }
    return typeof value === "string" || typeof value === "number"
        ? String(value).trim()
        : "";
};

/** A charge with its type; Invoify's default 0 means there is none. */
const currentCharge = (path: ChargeField, readValue: ReadValue): string => {
    const amount = Number(currentText(readValue(path)));
    if (amount === 0 || Number.isNaN(amount)) return "";
    const type = readValue(CHARGE_TYPE_PATHS[path]);
    return type === "percentage" ? `${amount}%` : String(amount);
};

/**
 * The rows with `replaces` set where the form already holds another value,
 * so the user sees what Apply would overwrite.
 */
export const withReplaced = (
    rows: readonly SummaryRow[],
    readValue: ReadValue
): SummaryRow[] =>
    rows.map((row) => {
        const current = isChargeField(row.path)
            ? currentCharge(row.path, readValue)
            : currentText(readValue(row.path));
        return current === "" || current === row.value
            ? row
            : { ...row, replaces: current };
    });

const issueRow = ({ path, reason }: FieldIssue): IssueRow => ({
    path,
    label: COPY.fieldLabel(path),
    reason,
});

export const issueGroups = (result: AutofillResult): IssueGroups => ({
    missing: result.missingFields.map((path) => ({
        path,
        label: COPY.fieldLabel(path),
    })),
    ambiguous: result.ambiguousFields.map(issueRow),
    invalid: result.invalidFields.map(issueRow),
});

/** Counts as the server does (code points); whitespace alone is empty. */
export const textStatus = (text: string): TextStatus => {
    const chars = countChars(text);
    const empty = text.trim() === "";
    const overLimit = chars > MAX_TEXT_CHARS;
    return {
        chars,
        max: MAX_TEXT_CHARS,
        empty,
        overLimit,
        canSubmit: !empty && !overLimit,
    };
};

/** The summary rows whose field still holds the AI's value. */
export const markedRows = (
    rows: readonly SummaryRow[],
    paths: readonly string[]
): SummaryRow[] => {
    const marked = new Set(paths);
    return rows.filter(({ path }) => marked.has(path));
};

const ROW_INDEX = /^details\.items\[(\d+)\]\./;

/** How many form rows still have at least one part the AI wrote. */
export const markedItemCount = (paths: readonly string[]): number =>
    new Set(
        paths.flatMap((path) => {
            const match = ROW_INDEX.exec(path);
            return match === null ? [] : [match[1]];
        })
    ).size;

/**
 * The items mode an apply uses, or `null` while it must wait for the user.
 * When the form has real rows (`askItemsMode`), only the user's own choice
 * counts: nothing is preselected, so Apply never drops their rows by
 * default. Without real rows both modes write the same rows.
 */
export const itemsModeToApply = (
    askItemsMode: boolean,
    chosen: ItemsMode | null
): ItemsMode | null => (askItemsMode ? chosen : (chosen ?? "replace"));
