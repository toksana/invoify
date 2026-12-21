import { stillSuggested } from "../applyToForm";
import type { AppliedMap } from "../applyToForm";

const sameList = (a: readonly string[], b: readonly string[]): boolean =>
    a.length === b.length && a.every((value, index) => value === b[index]);

/**
 * The paths still marked after a form change. Returns `previous` itself
 * when nothing changed, so a `useState` setter skips the re-render that
 * every keystroke would otherwise cause.
 */
export const nextSuggested = (
    previous: readonly string[],
    applied: AppliedMap,
    readValue: (path: string) => unknown
): readonly string[] => {
    const next = stillSuggested(applied, readValue);
    return sameList(previous, next) ? previous : next;
};
