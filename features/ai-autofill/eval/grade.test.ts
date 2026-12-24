import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { AUTOFILL_FIELDS } from "../fields";
import { answer, evalItem, expectedResult } from "../testing/evalFactory";
import type { ExpectedResult } from "../testing/fixtures";
import type { AutofillResult } from "../types";
import { gradeFields, gradeFlags, gradeItems, sameValue } from "./grade";

const TAX = "details.taxDetails.amount";
const PRICE = "items[0].unitPrice";

const gradeOf = (
    path: string,
    expected: ExpectedResult,
    result: AutofillResult
) => gradeFields(expected, result).find((grade) => grade.path === path);

describe("sameValue", () => {
    it("ignores letter case and a closing full stop, also inside objects", () => {
        const phrase = faker.lorem.words(3);

        const plain = sameValue(phrase, ` ${phrase.toUpperCase()}. `);
        const nested = sameValue(
            { kind: "relative", days: 30, phrase },
            { phrase: `${phrase}.`, days: 30, kind: "relative" }
        );

        expect(plain).toBe(true);
        expect(nested).toBe(true);
    });

    it.each([
        ["another text", "Net 30", "Net 31"],
        [
            "another amount",
            { amount: 19, amountType: "percentage" },
            { amount: 7, amountType: "percentage" },
        ],
        [
            "another amount type",
            { amount: 10, amountType: "percentage" },
            { amount: 10, amountType: "amount" },
        ],
        ["a number and its text", 10, "10"],
    ])("tells apart %s", (_label, a, b) => {
        expect(sameValue(a, b)).toBe(false);
    });
});

describe("gradeFields", () => {
    it("gives exactly one grade per form field, in order", () => {
        const grades = gradeFields(expectedResult(), answer());

        expect(grades.map(({ path }) => path)).toEqual([...AUTOFILL_FIELDS]);
    });

    it("tells a right value from a wrong and a lost one", () => {
        const name = faker.company.name();
        const expected = expectedResult({ values: { "sender.name": name } });

        const right = answer({ values: { "sender.name": name } });
        const wrong = answer({ values: { "sender.name": `${name} x` } });

        expect(gradeOf("sender.name", expected, right)?.verdict).toBe(
            "correct"
        );
        expect(gradeOf("sender.name", expected, wrong)?.verdict).toBe("wrong");
        expect(gradeOf("sender.name", expected, answer())?.verdict).toBe(
            "lost"
        );
    });

    it("accepts an alternative wording", () => {
        const expected = expectedResult({
            values: { "details.paymentTerms": "Net 30" },
            alternatives: { "details.paymentTerms": ["Terms are Net 30"] },
        });
        const result = answer({
            values: { "details.paymentTerms": "Terms are Net 30" },
        });

        const grade = gradeOf("details.paymentTerms", expected, result);

        expect(grade?.verdict).toBe("correct");
    });

    it("calls a value the text does not state hallucinated", () => {
        const city = faker.location.city();
        const result = answer({ values: { "sender.city": city } });

        const grade = gradeOf("sender.city", expectedResult(), result);

        expect(grade).toMatchObject({ verdict: "hallucinated", actual: city });
    });

    it("calls an unclear field that was filled hallucinated", () => {
        const expected = expectedResult({
            notFilled: { [TAX]: ["ambiguous", "invalid", "missing"] },
        });
        const result = answer({
            values: { [TAX]: { amount: 19, amountType: "percentage" } },
        });

        expect(gradeOf(TAX, expected, result)?.verdict).toBe("hallucinated");
    });

    it("calls an empty field misreported when the reason is not accepted", () => {
        const issue = { path: "sender.city", reason: faker.lorem.word() };
        const result = answer({ invalidFields: [issue] });

        const grade = gradeOf("sender.city", expectedResult(), result);

        expect(grade).toMatchObject({
            verdict: "misreported",
            status: "invalid",
        });
    });
});

describe("gradeFlags", () => {
    it("grades item parts by the reason they were left out", () => {
        const expected = expectedResult({
            notFilled: { [PRICE]: ["ambiguous"] },
        });
        const issue = { path: PRICE, reason: faker.lorem.word() };

        const flagged = answer({ ambiguousFields: [issue] });
        const rejected = answer({ invalidFields: [issue] });

        expect(gradeFlags(expected, flagged)).toEqual([
            { path: PRICE, verdict: "correct", status: "ambiguous" },
        ]);
        expect(gradeFlags(expected, rejected)[0]?.verdict).toBe("misreported");
        expect(gradeFlags(expected, answer())[0]).toMatchObject({
            verdict: "misreported",
            status: "unreported",
        });
    });
});

describe("gradeItems", () => {
    it("finds every expected item in any order, whatever its description", () => {
        const items = faker.helpers.multiple(evalItem, { count: 4 });
        const described = items.map((item) => ({
            ...item,
            description: faker.lorem.sentence(),
        }));
        const result = answer({ items: faker.helpers.shuffle(described) });

        const grade = gradeItems(expectedResult({ items }), result);

        expect(grade).toEqual({ expected: 4, found: 4, extra: [] });
    });

    it.each(["quantity", "unitPrice"] as const)(
        "does not match an item with another %s",
        (part) => {
            const item = evalItem();
            const changed = { ...item, [part]: item[part] + 1 };

            const grade = gradeItems(
                expectedResult({ items: [item] }),
                answer({ items: [changed] })
            );

            expect(grade).toEqual({ expected: 1, found: 0, extra: [changed] });
        }
    );

    it("matches a repeated item only as often as it is expected", () => {
        const item = evalItem();

        const grade = gradeItems(
            expectedResult({ items: [item] }),
            answer({ items: [item, item] })
        );

        expect(grade).toEqual({ expected: 1, found: 1, extra: [item] });
    });
});
