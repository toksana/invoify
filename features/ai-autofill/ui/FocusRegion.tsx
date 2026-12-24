"use client";

import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

export interface FocusRegionProps {
    /** Announced by screen readers when the region takes focus. */
    label: string;
    children: ReactNode;
}

/** The browser drops focus to `<body>` when the focused element goes away. */
const isFocusLost = (): boolean =>
    document.activeElement === null || document.activeElement === document.body;

/**
 * A view that replaces the button that opened it (Extract, Apply, Discard).
 * It picks up the focus that button loses, so keyboard and screen-reader
 * users stay in the panel. Focus the user has moved elsewhere, such as into
 * an invoice field while the AI answers, is left alone. Runs on mount only:
 * give each view its own `key`.
 */
export const FocusRegion = ({ label, children }: FocusRegionProps) => {
    const ref = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (isFocusLost()) ref.current?.focus({ preventScroll: true });
    }, []);

    return (
        <div
            ref={ref}
            role="group"
            aria-label={label}
            tabIndex={-1}
            className="outline-none"
        >
            {children}
        </div>
    );
};
