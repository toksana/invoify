import currencyDetails from "@/public/assets/data/currencies.json";

import { invalid, missing, ok } from "./outcome";
import type { FieldOutcome } from "./outcome";

/**
 * Codes Invoify's currency dropdown offers but its `currencies.json` lacks.
 * The dropdown loads its list from openexchangerates in the browser; the
 * server cannot rely on that request, so the difference is listed here.
 */
const DROPDOWN_ONLY_CODES = ["SLE", "XCG", "ZWG"] as const;

/**
 * The codes the user can pick in Invoify: the keys of the `currencies.json`
 * Invoify already uses on the server (amount in words), plus the
 * dropdown-only codes. Built once.
 */
export const SUPPORTED_CURRENCIES: ReadonlySet<string> = new Set([
    ...Object.keys(currencyDetails),
    ...DROPDOWN_ONLY_CODES,
]);

/** Accepts a supported code in any case; never guesses from symbols. */
export const normalizeCurrency = (raw: string | null): FieldOutcome<string> => {
    if (raw === null || raw.trim() === "") return missing;
    const code = raw.trim().toUpperCase();
    return SUPPORTED_CURRENCIES.has(code)
        ? ok(code)
        : invalid("Not a supported ISO 4217 currency code");
};
