import { ambiguous, invalid, ok } from "./outcome";
import type { FieldOutcome } from "./outcome";

export type DecimalSeparator = "." | ",";

/** What groups thousands: one of the separators, or a space or apostrophe. */
type GroupMark = DecimalSeparator | " ";

interface Layout {
    decimal: DecimalSeparator | null;
    group: DecimalSeparator | null;
}

type Reading =
    | { kind: "layout"; layout: Layout }
    | { kind: "ambiguous"; separator: DecimalSeparator };

const SEPARATORS: readonly DecimalSeparator[] = [".", ","];

/** Spaces of any width (`\s` covers the no-break ones) and apostrophes. */
const SPACER = /[\s'’]/;
const SPACERS = /[\s'’]/g;
/**
 * One number: an optional minus, then digits and separators, with a spacer
 * only between two digits ("1 200,50"). Words and symbols end it.
 */
const NUMBER = /(?:-\s*)?(?:\d|[.,]\d)(?:[\d.,]|[\s'’](?=\d))*/g;
/** The typographic minus (U+2212) that nb-NO and nn-NO write. */
const TYPOGRAPHIC_MINUS = /−/g;
/** "(15.00)" is negative in accounting; rejected rather than guessed. */
const IN_PARENTHESES = /^\(.*\)$/s;
const LEADING_MINUS = /^-\s*/;
const FRACTION_TAIL = /[.,].*$/;
const DIGITS = /^\d*$/;
const GROUP_SIZE = 3;

const AMBIGUOUS_REASON =
    "A single separator before exactly 3 digits can mean thousands or decimals";

const other = (separator: DecimalSeparator): DecimalSeparator =>
    separator === "." ? "," : ".";

const layout = (
    decimal: DecimalSeparator | null,
    group: DecimalSeparator | null
): Reading => ({ kind: "layout", layout: { decimal, group } });

/**
 * Indian grouping puts 2 digits in each middle group (12,34,567.89) and is
 * only ever written with commas.
 */
const middleGroupSizes = (mark: GroupMark): number[] =>
    mark === "," ? [2, GROUP_SIZE] : [GROUP_SIZE];

/**
 * First group 1–3 digits without a leading zero, last group 3, groups in
 * between all 3 (western) or, with commas, all 2 (Indian lakh/crore).
 */
const isValidGrouping = (groups: string[], mark: GroupMark): boolean => {
    const [first, ...rest] = groups;
    const last = rest.at(-1);
    const middle = rest.slice(0, -1);
    return (
        first.length >= 1 &&
        first.length <= GROUP_SIZE &&
        !first.startsWith("0") &&
        last?.length === GROUP_SIZE &&
        middleGroupSizes(mark).some((size) =>
            middle.every((group) => group.length === size)
        )
    );
};

/** Spacers may only group the integer part by 3 ("1 234 567,89"). */
const isValidSpacing = (unsignedNumber: string): boolean => {
    const groups = unsignedNumber.split(SPACER);
    if (groups.length === 1) return true;
    const integerGroups = groups.map((group, index) =>
        index === groups.length - 1 ? group.replace(FRACTION_TAIL, "") : group
    );
    return (
        integerGroups.every((group) => DIGITS.test(group)) &&
        isValidGrouping(integerGroups, " ")
    );
};

/** The only number in the text; null when there is none or more than one. */
const singleNumber = (text: string): string | null => {
    const numbers = text.match(NUMBER) ?? [];
    return numbers.length === 1 ? numbers[0] : null;
};

/**
 * The one signed number of the text without symbols, words and spacers
 * ("-1200,50"); null when there is none, several, or the spacing is wrong.
 */
const clean = (raw: string): string | null => {
    const text = raw.trim().replace(TYPOGRAPHIC_MINUS, "-");
    if (IN_PARENTHESES.test(text)) return null;
    const number = singleNumber(text);
    if (number === null) return null;
    const unsignedNumber = number.replace(LEADING_MINUS, "");
    if (!isValidSpacing(unsignedNumber)) return null;
    const sign = unsignedNumber === number ? "" : "-";
    return sign + unsignedNumber.replace(SPACERS, "");
};

/**
 * Which separator is the decimal one, from the digits alone:
 * - both present → the last one is decimal;
 * - one kind, repeated → it groups thousands;
 * - one kind, once, where it could also group thousands ("1.200", but not
 *   "0.500", ".500" or "1234.567") → ambiguous;
 * - one kind, once, otherwise → decimal.
 */
const readLayout = (digits: string): Reading => {
    const present = SEPARATORS.filter((sep) => digits.includes(sep));
    if (present.length === 0) return layout(null, null);
    if (present.length === 2) {
        const decimal =
            digits.lastIndexOf(".") > digits.lastIndexOf(",") ? "." : ",";
        return layout(decimal, other(decimal));
    }
    const [separator] = present;
    const parts = digits.split(separator);
    if (parts.length > 2) return layout(null, separator);
    return isValidGrouping(parts, separator)
        ? { kind: "ambiguous", separator }
        : layout(separator, null);
};

/** Applies a layout; null when the digits do not fit it. */
const toNumber = (
    digits: string,
    { decimal, group }: Layout
): number | null => {
    const [integer, fraction = "", ...extra] =
        decimal === null ? [digits] : digits.split(decimal);
    if (extra.length > 0 || !DIGITS.test(fraction)) return null;

    const groups = group === null ? [integer] : integer.split(group);
    if (!groups.every((part) => DIGITS.test(part))) return null;
    if (group !== null && !isValidGrouping(groups, group)) return null;

    const value = Number(`${groups.join("") || "0"}.${fraction || "0"}`);
    return Number.isFinite(value) ? value : null;
};

const unsigned = (cleaned: string): string => cleaned.replace(/^-/, "");

/**
 * The decimal separator the unambiguous numbers of one document agree on,
 * or null when there is no evidence or the evidence conflicts.
 */
export const documentDecimalHint = (
    raws: readonly string[]
): DecimalSeparator | null => {
    const evidence = raws.flatMap((raw) => {
        const cleaned = clean(raw);
        if (cleaned === null) return [];
        const digits = unsigned(cleaned);
        const reading = readLayout(digits);
        if (reading.kind !== "layout") return [];
        if (toNumber(digits, reading.layout) === null) return [];
        const { decimal, group } = reading.layout;
        if (decimal !== null) return [decimal];
        return group === null ? [] : [other(group)];
    });
    const agreed = new Set(evidence);
    return agreed.size === 1 ? [...agreed][0] : null;
};

/**
 * Parses an amount exactly as written ("1.200,50 €", "$1,200.50", "10%").
 * A single separator before exactly 3 digits ("1.200") is resolved by the
 * document's decimal separator, or reported as ambiguous without one.
 */
export const parseAmount = (
    raw: string,
    hint: DecimalSeparator | null
): FieldOutcome<number> => {
    const cleaned = clean(raw);
    if (cleaned === null) return invalid("Not a number");
    const digits = unsigned(cleaned);

    const reading = readLayout(digits);
    if (reading.kind === "ambiguous" && hint === null) {
        return ambiguous(AMBIGUOUS_REASON);
    }
    const chosen =
        reading.kind === "layout"
            ? reading.layout
            : hint === reading.separator
              ? { decimal: hint, group: null }
              : { decimal: null, group: reading.separator };

    const value = toNumber(digits, chosen);
    if (value === null) return invalid("Not a number");
    return ok(cleaned.startsWith("-") ? -value : value);
};
