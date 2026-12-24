import type { ExpectedResult, FixtureName } from "../testing/fixtures";
import type { AutofillResult } from "../types";
import { costUsd } from "./cost";
import { gradeFields, gradeFlags, gradeItems } from "./grade";
import type { ItemsGrade, PathGrade, Verdict } from "./grade";
import type { CallRecord } from "./recorder";

/** One extraction of one fixture. */
export interface EvalRun {
    fixture: FixtureName;
    expected: ExpectedResult;
    /** Null when the extraction gave no answer (see `failure`). */
    result: AutofillResult | null;
    failure?: "timeout" | "validation_retry_failed";
    calls: readonly CallRecord[];
    durationMs: number;
}

/** A share with its counts; `value` is null when there was nothing to count. */
export interface Rate {
    hits: number;
    total: number;
    value: number | null;
}

export interface EvalScore {
    runs: number;
    /** Runs whose first call matched the wire schema. */
    schemaFirstAttempt: Rate;
    /** Runs that ended with an answer, retry included. */
    answered: Rate;
    /** Runs that needed the validation retry. */
    retried: Rate;
    /** Form fields with the right value or rightly left empty. */
    fieldAccuracy: Rate;
    /** Fields filled although they had to stay empty. */
    hallucination: Rate;
    /** Fields the text does not state that were reported as missing. */
    missingRecall: Rate;
    /** Unclear fields and item parts left empty with an accepted reason. */
    flagRecall: Rate;
    /** Expected line items found. */
    itemAccuracy: Rate;
    /** Line items in the answers that the texts do not contain. */
    extraItems: number;
    /** Stated fields kept in answers where something else was unusable. */
    salvage: Rate;
    latencyP50Ms: number | null;
    latencyP95Ms: number | null;
    /** Mean per run; null when unknown (see `costUsd`). */
    costPerRunUsd: number | null;
}

interface GradedRun {
    result: AutofillResult;
    fields: PathGrade[];
    flags: PathGrade[];
    items: ItemsGrade;
}

export const rate = (hits: number, total: number): Rate => ({
    hits,
    total,
    value: total === 0 ? null : hits / total,
});

const shareOf = <T>(values: readonly T[], test: (value: T) => boolean): Rate =>
    rate(values.filter(test).length, values.length);

/** Nearest-rank percentile (`share` in 0–1]; null for no values. */
export const percentile = (
    values: readonly number[],
    share: number
): number | null => {
    const sorted = [...values].sort((a, b) => a - b);
    const rank = Math.max(1, Math.ceil(share * sorted.length));
    return sorted[rank - 1] ?? null;
};

/**
 * What a run without an answer counts as: every stated field and item lost,
 * nothing reported.
 */
const NO_ANSWER: AutofillResult = {
    values: {},
    items: [],
    missingFields: [],
    ambiguousFields: [],
    invalidFields: [],
};

const gradeRun = (run: EvalRun): GradedRun => {
    const result = run.result ?? NO_ANSWER;
    return {
        result,
        fields: gradeFields(run.expected, result),
        flags: gradeFlags(run.expected, result),
        items: gradeItems(run.expected, result),
    };
};

const hasVerdict =
    (verdict: Verdict) =>
    (grade: PathGrade): boolean =>
        grade.verdict === verdict;

const isStated = ({ expected }: PathGrade): boolean => expected !== undefined;

const isPartial = ({ result }: GradedRun): boolean =>
    result.ambiguousFields.length > 0 || result.invalidFields.length > 0;

/** Fields the fixture leaves empty because the text does not state them. */
const notStatedGrades = (runs: readonly EvalRun[], graded: GradedRun[]) =>
    graded.flatMap(({ fields }, index) =>
        fields.filter(
            (grade) =>
                !isStated(grade) &&
                !(grade.path in runs[index].expected.notFilled)
        )
    );

const itemRate = (graded: readonly GradedRun[]): Rate =>
    rate(
        graded.reduce((sum, { items }) => sum + items.found, 0),
        graded.reduce((sum, { items }) => sum + items.expected, 0)
    );

const meanCost = (modelId: string, runs: readonly EvalRun[]): number | null => {
    if (runs.length === 0) return null;
    const total = costUsd(
        modelId,
        runs.flatMap(({ calls }) => calls)
    );
    // A timed-out call reports no usage, so the total would be too low.
    const unpriced = runs.some(({ failure }) => failure === "timeout");
    return total === null || unpriced ? null : total / runs.length;
};

type CallScore = Pick<
    EvalScore,
    | "schemaFirstAttempt"
    | "answered"
    | "retried"
    | "latencyP50Ms"
    | "latencyP95Ms"
>;

/** How the calls went, whatever they answered. */
const scoreCalls = (runs: readonly EvalRun[]): CallScore => {
    const latencies = runs.map(({ durationMs }) => durationMs);
    return {
        schemaFirstAttempt: shareOf(
            runs,
            ({ calls }) => (calls[0]?.output ?? null) !== null
        ),
        answered: shareOf(runs, ({ result }) => result !== null),
        retried: shareOf(runs, ({ calls }) => calls.length > 1),
        latencyP50Ms: percentile(latencies, 0.5),
        latencyP95Ms: percentile(latencies, 0.95),
    };
};

type FieldScore = Pick<
    EvalScore,
    | "fieldAccuracy"
    | "hallucination"
    | "missingRecall"
    | "flagRecall"
    | "salvage"
>;

/** How right the form fields are. */
const scoreFields = (
    runs: readonly EvalRun[],
    graded: GradedRun[]
): FieldScore => {
    const fields = graded.flatMap((run) => run.fields);
    const flags = graded.flatMap((run) => run.flags);
    const salvaged = graded.filter(isPartial).flatMap((run) => run.fields);
    const isCorrect = hasVerdict("correct");
    return {
        fieldAccuracy: shareOf(fields, isCorrect),
        hallucination: shareOf(
            fields.filter((grade) => !isStated(grade)),
            hasVerdict("hallucinated")
        ),
        missingRecall: shareOf(notStatedGrades(runs, graded), isCorrect),
        flagRecall: shareOf(flags, isCorrect),
        salvage: shareOf(salvaged.filter(isStated), isCorrect),
    };
};

/** All metrics of one eval, over every run of every fixture. */
export const scoreRuns = (
    modelId: string,
    runs: readonly EvalRun[]
): EvalScore => {
    const graded = runs.map(gradeRun);
    return {
        runs: runs.length,
        ...scoreCalls(runs),
        ...scoreFields(runs, graded),
        itemAccuracy: itemRate(graded),
        extraItems: graded.reduce(
            (sum, { items }) => sum + items.extra.length,
            0
        ),
        costPerRunUsd: meanCost(modelId, runs),
    };
};
