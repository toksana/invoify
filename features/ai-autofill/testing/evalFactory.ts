import { faker } from "@faker-js/faker";

import { AUTOFILL_FIELDS } from "../fields";
import type { AutofillItem, AutofillResult } from "../types";
import type { ExpectedResult } from "./fixtures";

/** Test data for the eval: line items, expected results and answers. */
export const evalItem = (): AutofillItem => ({
    name: faker.commerce.productName(),
    description: "",
    quantity: faker.number.int({ min: 1, max: 20 }),
    unitPrice: faker.number.float({ min: 1, max: 900, fractionDigits: 2 }),
});

export const expectedResult = (
    overrides: Partial<ExpectedResult> = {}
): ExpectedResult => ({
    values: {},
    alternatives: {},
    notFilled: {},
    items: [],
    ...overrides,
});

/** An answer that fills `values` and reports every other field as missing. */
export const answer = (
    overrides: Partial<AutofillResult> = {}
): AutofillResult => {
    const partial = {
        values: {},
        items: [],
        ambiguousFields: [],
        invalidFields: [],
        ...overrides,
    };
    const reported = new Set<string>([
        ...Object.keys(partial.values),
        ...[...partial.ambiguousFields, ...partial.invalidFields].map(
            ({ path }) => path
        ),
    ]);
    return {
        missingFields: AUTOFILL_FIELDS.filter((path) => !reported.has(path)),
        ...partial,
    };
};
