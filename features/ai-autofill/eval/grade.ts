import { isDeepStrictEqual } from "node:util";

import { AUTOFILL_FIELDS } from "../fields";
import type { AutofillField } from "../fields";
import type {
    ExpectedResult,
    ExpectedValue,
    NotFilledStatus,
} from "../testing/fixtures";
import type { AutofillItem, AutofillResult } from "../types";

/**
 * - `correct`: the right value, or left empty for an accepted reason;
 * - `wrong`: filled, but with another value than the text states;
 * - `lost`: the text states it, the answer leaves it empty;
 * - `hallucinated`: filled although it had to stay empty;
 * - `misreported`: rightly left empty, but for a reason not accepted.
 */
export type Verdict =
    | "correct"
    | "wrong"
    | "lost"
    | "hallucinated"
    | "misreported";

export type FieldStatus = NotFilledStatus | "filled" | "unreported";

export interface PathGrade {
    path: string;
    verdict: Verdict;
    status: FieldStatus;
    /** The expected value; absent when the path had to stay empty. */
    expected?: ExpectedValue;
    /** The answer's value; absent when the path was left empty. */
    actual?: unknown;
}

export interface ItemsGrade {
    expected: number;
    /** Expected items found with their name, quantity and unit price. */
    found: number;
    /** Items in the answer that match no expected one. */
    extra: AutofillItem[];
}

const TRAILING_STOP = /[.\s]+$/;

const comparableText = (value: string): string =>
    value.trim().replace(TRAILING_STOP, "").toLowerCase();

/** Letter case and a closing full stop never make a value wrong. */
const comparable = (value: unknown): unknown => {
    if (typeof value === "string") return comparableText(value);
    if (typeof value !== "object" || value === null) return value;
    return Object.fromEntries(
        Object.entries(value).map(([key, part]) => [key, comparable(part)])
    );
};

export const sameValue = (a: unknown, b: unknown): boolean =>
    isDeepStrictEqual(comparable(a), comparable(b));

/** What the answer did with a path; `unreported` when it says nothing. */
const statusOf = (result: AutofillResult, path: string): FieldStatus => {
    if (path in result.values) return "filled";
    const isListed = (issues: readonly { path: string }[]): boolean =>
        issues.some((issue) => issue.path === path);
    if (isListed(result.ambiguousFields)) return "ambiguous";
    if (isListed(result.invalidFields)) return "invalid";
    return result.missingFields.some((field) => field === path)
        ? "missing"
        : "unreported";
};

const gradeStated = (
    path: AutofillField,
    expected: ExpectedValue,
    alternatives: readonly ExpectedValue[],
    result: AutofillResult
): PathGrade => {
    const status = statusOf(result, path);
    if (status !== "filled") return { path, verdict: "lost", status, expected };
    const actual = result.values[path];
    const accepted = [expected, ...alternatives];
    const verdict = accepted.some((value) => sameValue(value, actual))
        ? "correct"
        : "wrong";
    return { path, verdict, status, expected, actual };
};

const gradeEmpty = (
    path: string,
    accepted: readonly NotFilledStatus[],
    result: AutofillResult
): PathGrade => {
    const status = statusOf(result, path);
    if (status === "filled") {
        const actual = result.values[path as AutofillField];
        return { path, verdict: "hallucinated", status, actual };
    }
    const isAccepted = accepted.some((candidate) => candidate === status);
    return { path, verdict: isAccepted ? "correct" : "misreported", status };
};

const NOT_STATED: readonly NotFilledStatus[] = ["missing"];

/** One grade per form field, in `AUTOFILL_FIELDS` order. */
export const gradeFields = (
    expected: ExpectedResult,
    result: AutofillResult
): PathGrade[] =>
    AUTOFILL_FIELDS.map((path) => {
        const value = expected.values[path];
        return value === undefined
            ? gradeEmpty(path, expected.notFilled[path] ?? NOT_STATED, result)
            : gradeStated(
                  path,
                  value,
                  expected.alternatives[path] ?? [],
                  result
              );
    });

/**
 * One grade per path the fixture says needs a review (`notFilled`): form
 * fields and item parts (`items[0].unitPrice`) alike.
 */
export const gradeFlags = (
    expected: ExpectedResult,
    result: AutofillResult
): PathGrade[] =>
    Object.entries(expected.notFilled).map(([path, accepted]) =>
        gradeEmpty(path, accepted ?? NOT_STATED, result)
    );

/** Descriptions are free text the fixtures do not state, so not compared. */
const sameItem = (a: AutofillItem, b: AutofillItem): boolean =>
    sameValue(a.name, b.name) &&
    a.quantity === b.quantity &&
    a.unitPrice === b.unitPrice;

/** Each item of the answer matches at most one expected item. */
export const gradeItems = (
    expected: ExpectedResult,
    result: AutofillResult
): ItemsGrade => {
    const extra = expected.items.reduce<AutofillItem[]>(
        (left, wanted) => {
            const index = left.findIndex((item) => sameItem(item, wanted));
            return index === -1
                ? left
                : left.filter((_item, position) => position !== index);
        },
        [...result.items]
    );
    return {
        expected: expected.items.length,
        found: result.items.length - extra.length,
        extra,
    };
};
