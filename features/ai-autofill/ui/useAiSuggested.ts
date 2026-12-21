import { useCallback, useEffect, useMemo, useState } from "react";
import { useFormContext } from "react-hook-form";

import type { InvoiceType, NameType } from "@/types";

import { stillSuggested } from "../applyToForm";
import type { AppliedMap } from "../applyToForm";
import { buildHighlightCss } from "./highlightCss";
import { nextSuggested } from "./suggested";

export interface AiSuggested {
    /** Paths the AI filled that the user has not edited since. */
    paths: readonly string[];
    /** The highlight rule for `paths`; `""` when there is none. */
    css: string;
    /** Starts marking what one apply wrote; replaces earlier marks. */
    track: (applied: AppliedMap) => void;
    clear: () => void;
}

const EMPTY: AppliedMap = new Map();

/** Only called with paths, so only in the browser after an apply. */
const escapeCss = (value: string): string => CSS.escape(value);

/**
 * The "AI suggested" marks. A path stays marked while its form value still
 * equals the applied one; the first edit drops it. Paths such as
 * `details.items[0].name` are read with RHF's own path syntax.
 */
export const useAiSuggested = (): AiSuggested => {
    const { subscribe, getValues } = useFormContext<InvoiceType>();
    const [applied, setApplied] = useState<AppliedMap>(EMPTY);
    const [paths, setPaths] = useState<readonly string[]>([]);

    const readValue = useCallback(
        (path: string): unknown => getValues(path as NameType),
        [getValues]
    );

    useEffect(() => {
        if (applied.size === 0) return undefined;
        return subscribe({
            formState: { values: true },
            callback: () =>
                setPaths((previous) =>
                    nextSuggested(previous, applied, readValue)
                ),
        });
    }, [applied, readValue, subscribe]);

    const track = useCallback(
        (next: AppliedMap) => {
            setApplied(next);
            setPaths(stillSuggested(next, readValue));
        },
        [readValue]
    );

    const clear = useCallback(() => {
        setApplied(EMPTY);
        setPaths([]);
    }, []);

    const css = useMemo(() => buildHighlightCss(paths, escapeCss), [paths]);

    return { paths, css, track, clear };
};
