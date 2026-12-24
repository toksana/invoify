import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { AUTOFILL_FIELDS } from "../fields";
import { DEFAULT_MODEL } from "../server/modelGenerate";
import { answer, evalItem, expectedResult } from "../testing/evalFactory";
import { callRecord, evalRun } from "../testing/evalRunFactory";
import { costUsd } from "./cost";
import { percentile, scoreRuns } from "./score";

const FIELD_COUNT = AUTOFILL_FIELDS.length;
const TAX = "details.taxDetails.amount";

describe("percentile", () => {
    it("takes the nearest rank, whatever the order", () => {
        const values = faker.helpers.shuffle(
            Array.from({ length: 15 }, (_value, index) => index + 1)
        );

        expect(percentile(values, 0.5)).toBe(8);
        expect(percentile(values, 0.95)).toBe(15);
        expect(percentile(values, 1)).toBe(15);
    });

    it("handles one value and none", () => {
        const only = faker.number.int();

        expect(percentile([only], 0.5)).toBe(only);
        expect(percentile([], 0.5)).toBeNull();
    });
});

describe("scoreRuns", () => {
    it("gives full marks to a perfect answer", () => {
        const name = faker.company.name();
        const items = [evalItem(), evalItem()];
        const run = evalRun({
            expected: expectedResult({
                values: { "sender.name": name },
                items,
            }),
            result: answer({ values: { "sender.name": name }, items }),
        });

        const score = scoreRuns(DEFAULT_MODEL, [run]);

        expect(score).toMatchObject({
            schemaFirstAttempt: { value: 1 },
            answered: { value: 1 },
            retried: { value: 0 },
            fieldAccuracy: { hits: FIELD_COUNT, total: FIELD_COUNT },
            hallucination: { hits: 0, total: FIELD_COUNT - 1 },
            missingRecall: { hits: FIELD_COUNT - 1, total: FIELD_COUNT - 1 },
            itemAccuracy: { hits: 2, total: 2 },
            extraItems: 0,
        });
    });

    it("counts a value for an unstated field as a hallucination", () => {
        const run = evalRun({
            result: answer({
                values: { "sender.city": faker.location.city() },
            }),
        });

        const score = scoreRuns(DEFAULT_MODEL, [run]);

        expect(score.hallucination).toMatchObject({
            hits: 1,
            total: FIELD_COUNT,
        });
        expect(score.fieldAccuracy.hits).toBe(FIELD_COUNT - 1);
    });

    it("keeps unclear fields out of the missing recall", () => {
        const run = evalRun({
            expected: expectedResult({ notFilled: { [TAX]: ["invalid"] } }),
            result: answer({
                invalidFields: [{ path: TAX, reason: faker.lorem.word() }],
            }),
        });

        const score = scoreRuns(DEFAULT_MODEL, [run]);

        expect(score.missingRecall).toMatchObject({
            hits: FIELD_COUNT - 1,
            total: FIELD_COUNT - 1,
        });
        expect(score.flagRecall).toMatchObject({ hits: 1, total: 1 });
    });

    it("measures salvage only on answers with an unusable part", () => {
        const name = faker.company.name();
        const expected = expectedResult({
            values: { "sender.name": name, "sender.city": "Berlin" },
        });
        const clean = evalRun({ expected, result: answer() });
        const partial = evalRun({
            expected,
            result: answer({
                values: { "sender.name": name },
                invalidFields: [
                    { path: "sender.city", reason: faker.lorem.word() },
                ],
            }),
        });

        const score = scoreRuns(DEFAULT_MODEL, [clean, partial]);

        expect(score.salvage).toMatchObject({ hits: 1, total: 2 });
        expect(scoreRuns(DEFAULT_MODEL, [clean]).salvage.value).toBeNull();
    });

    it("counts a run without an answer as everything lost, nothing invented", () => {
        const run = evalRun({
            expected: expectedResult({
                values: { "sender.name": faker.company.name() },
                items: [evalItem()],
            }),
            result: null,
            failure: "validation_retry_failed",
            calls: [callRecord({ output: null }), callRecord({ output: null })],
        });

        const score = scoreRuns(DEFAULT_MODEL, [run]);

        expect(score).toMatchObject({
            schemaFirstAttempt: { hits: 0, total: 1 },
            answered: { hits: 0, total: 1 },
            retried: { hits: 1, total: 1 },
            fieldAccuracy: { hits: 0, total: FIELD_COUNT },
            hallucination: { hits: 0 },
            itemAccuracy: { hits: 0, total: 1 },
        });
    });

    it("averages the cost over runs, retries included", () => {
        const first = [callRecord(), callRecord()];
        const second = [callRecord()];
        const total = costUsd(DEFAULT_MODEL, [...first, ...second]) ?? 0;

        const score = scoreRuns(DEFAULT_MODEL, [
            evalRun({ calls: first }),
            evalRun({ calls: second }),
        ]);

        expect(score.costPerRunUsd).toBeCloseTo(total / 2, 10);
    });

    it("does not state a cost when a run timed out", () => {
        const timedOut = evalRun({
            result: null,
            failure: "timeout",
            calls: [],
        });

        const score = scoreRuns(DEFAULT_MODEL, [evalRun(), timedOut]);

        expect(score.costPerRunUsd).toBeNull();
    });

    it("has no rates, latency or cost without runs", () => {
        const score = scoreRuns(DEFAULT_MODEL, []);

        expect(score).toMatchObject({
            runs: 0,
            fieldAccuracy: { total: 0, value: null },
            latencyP50Ms: null,
            costPerRunUsd: null,
        });
    });
});
