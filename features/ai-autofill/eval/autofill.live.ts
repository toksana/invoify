import { mkdirSync, writeFileSync } from "node:fs";

import { expect, it } from "vitest";

import { ValidationRetryFailedError } from "../server/errors";
import { createExtractor } from "../server/extract";
import { EXTRACTION_TIMEOUT_MS } from "../server/limits";
import { callModel, resolveModelId } from "../server/modelGenerate";
import { withTimeout } from "../server/timeout";
import type { TimedResult } from "../server/timeout";
import { FIXTURE_NAMES, loadFixture } from "../testing/fixtures";
import type { Fixture } from "../testing/fixtures";
import type { AutofillResult } from "../types";
import { createRecorder } from "./recorder";
import { runNotes, scoreTable } from "./report";
import { scoreRuns } from "./score";
import type { EvalRun } from "./score";

/**
 * Live eval: every fixture through the production extractor, prompt, model
 * and time budget. It skips the HTTP handler, whose per-minute limit would
 * stop it. Low scores are reported, not failed; only an eval that could not
 * run (no key, provider error) fails.
 *
 * `AI_AUTOFILL_EVAL_RECORD=true` also saves the first run's raw answer of
 * each fixture to `fixtures/responses/`.
 */
const RUNS_PER_FIXTURE = 3;
const TOTAL_RUNS = FIXTURE_NAMES.length * RUNS_PER_FIXTURE;
const SPARE_MS = 10_000;

const RESPONSES_DIR = new URL("../fixtures/responses/", import.meta.url);
const REPORT_FILE = new URL("./report.json", import.meta.url);

const modelId = resolveModelId(process.env.AI_AUTOFILL_MODEL);
const shouldRecord = process.env.AI_AUTOFILL_EVAL_RECORD === "true";

const writeJson = (file: URL, value: unknown): void =>
    writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);

/** A run without an answer is a score; any other error stops the eval. */
const outcomeOf = (
    timed: TimedResult<AutofillResult>
): Pick<EvalRun, "result" | "failure"> => {
    if (timed.status === "ok") return { result: timed.value };
    if (timed.status === "timeout") return { result: null, failure: "timeout" };
    if (
        timed.status === "error" &&
        timed.error instanceof ValidationRetryFailedError
    ) {
        return { result: null, failure: "validation_retry_failed" };
    }
    throw timed.status === "error" ? timed.error : new Error("Aborted");
};

const runFixture = async ({
    name,
    text,
    expected,
}: Fixture): Promise<EvalRun> => {
    const { generate, calls } = createRecorder(callModel);
    const extract = createExtractor({ generate });
    const startedAt = performance.now();
    const timed = await withTimeout(
        (signal) => extract({ text, signal }),
        EXTRACTION_TIMEOUT_MS
    );
    const durationMs = Math.round(performance.now() - startedAt);
    return { fixture: name, expected, ...outcomeOf(timed), calls, durationMs };
};

/** The answer the extractor used: the last one that matched the schema. */
const recordResponse = ({ fixture, calls }: EvalRun): void => {
    const output = calls.findLast((call) => call.output !== null)?.output;
    if (output === undefined) return;
    mkdirSync(RESPONSES_DIR, { recursive: true });
    writeJson(new URL(`${fixture}.json`, RESPONSES_DIR), output);
};

/** One fixture's runs, one after another. */
const runRepeatedly = async (fixture: Fixture): Promise<EvalRun[]> => {
    const runs: EvalRun[] = [];
    for (let attempt = 0; attempt < RUNS_PER_FIXTURE; attempt += 1) {
        const run = await runFixture(fixture);
        if (shouldRecord && attempt === 0) recordResponse(run);
        runs.push(run);
    }
    return runs;
};

/**
 * The fixtures run side by side: the wait is on the provider, not on this
 * machine, and the number of parallel calls stays at one per fixture.
 */
const runAll = async (): Promise<EvalRun[]> =>
    (
        await Promise.all(FIXTURE_NAMES.map(loadFixture).map(runRepeatedly))
    ).flat();

const runSummary = (run: EvalRun) => ({
    fixture: run.fixture,
    durationMs: run.durationMs,
    calls: run.calls.map(({ inputTokens, outputTokens }) => ({
        inputTokens,
        outputTokens,
    })),
    notes: runNotes(run),
});

it(
    `extracts ${FIXTURE_NAMES.length} fixtures × ${RUNS_PER_FIXTURE} runs with ${modelId}`,
    async () => {
        if ((process.env.ANTHROPIC_API_KEY ?? "").trim() === "") {
            throw new Error(
                "ANTHROPIC_API_KEY is not set. Add it to .env.local."
            );
        }

        const runs = await runAll();
        const score = scoreRuns(modelId, runs);
        const summaries = runs.map(runSummary);

        writeJson(REPORT_FILE, {
            model: modelId,
            date: new Date().toISOString().slice(0, 10),
            score,
            runs: summaries,
        });
        console.log(`${scoreTable(score)}\n`);
        summaries.forEach(({ fixture, durationMs, notes }) =>
            console.log(
                [`${fixture} (${durationMs} ms)`, ...notes].join("\n  - ")
            )
        );
        expect(runs).toHaveLength(TOTAL_RUNS);
    },
    TOTAL_RUNS * EXTRACTION_TIMEOUT_MS + SPARE_MS
);
