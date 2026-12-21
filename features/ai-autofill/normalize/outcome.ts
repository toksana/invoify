/**
 * Result of normalizing one extracted field. `missing` means the text did not
 * mention it, `ambiguous` that it did but the value needs a human decision,
 * `invalid` that the value cannot be used. Reasons never echo the input.
 */
export type FieldOutcome<T> =
    | { status: "ok"; value: T }
    | { status: "missing" }
    | { status: "ambiguous"; reason: string }
    | { status: "invalid"; reason: string };

export const ok = <T>(value: T): FieldOutcome<T> => ({ status: "ok", value });

export const missing = { status: "missing" } as const;

export const ambiguous = (reason: string) =>
    ({ status: "ambiguous", reason }) as const;

export const invalid = (reason: string) =>
    ({ status: "invalid", reason }) as const;
