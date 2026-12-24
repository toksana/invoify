import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { DEFAULT_MODEL } from "../server/modelGenerate";
import { answer, evalItem, expectedResult } from "../testing/evalFactory";
import { evalRun } from "../testing/evalRunFactory";
import { runNotes, scoreTable } from "./report";
import { scoreRuns } from "./score";

const TAX = "details.taxDetails.amount";

describe("scoreTable", () => {
    it("shows rates with their counts and latency in seconds", () => {
        const runs = [evalRun({ durationMs: 2345 })];

        const table = scoreTable(scoreRuns(DEFAULT_MODEL, runs));

        expect(table).toContain("| Answered, after the retry | 100.0% (1/1) |");
        expect(table).toContain("| Latency p50 | 2.3 s |");
    });

    it("shows n/a, not zero, for what was not measured", () => {
        const table = scoreTable(scoreRuns(DEFAULT_MODEL, []));

        expect(table).toContain("| Field accuracy | n/a |");
        expect(table).toContain("| Cost per run | n/a |");
    });
});

describe("runNotes", () => {
    it("has nothing to say about a perfect answer", () => {
        expect(runNotes(evalRun())).toEqual([]);
    });

    it("names the wrong field with both values", () => {
        const [wanted, got] = faker.helpers.uniqueArray(
            () => faker.string.alpha(8),
            2
        );
        const run = evalRun({
            expected: expectedResult({ values: { "sender.name": wanted } }),
            result: answer({ values: { "sender.name": got } }),
        });

        expect(runNotes(run)).toEqual([
            `sender.name: wrong, expected "${wanted}" got "${got}"`,
        ]);
    });

    it("always says how an unclear value was reported", () => {
        const run = evalRun({
            expected: expectedResult({
                notFilled: { [TAX]: ["missing", "invalid"] },
            }),
            result: answer(),
        });

        expect(runNotes(run)).toEqual([
            `${TAX}: unclear in the text, got missing`,
        ]);
    });

    it("lists lost and extra items, and a run without an answer", () => {
        const extra = evalItem();
        const run = evalRun({
            expected: expectedResult({ items: [evalItem()] }),
            result: answer({ items: [extra] }),
        });
        const failed = evalRun({ result: null, failure: "timeout" });

        expect(runNotes(run)).toEqual([
            "1 expected line item(s) not found",
            `extra item: ${JSON.stringify(extra)}`,
        ]);
        expect(runNotes(failed)).toEqual(["no answer: timeout"]);
    });
});
