import { gradeFields, gradeFlags, gradeItems } from "./grade";
import type { PathGrade } from "./grade";
import type { EvalRun, EvalScore, Rate } from "./score";

const NOT_AVAILABLE = "n/a";

const formatRate = ({ hits, total, value }: Rate): string =>
    value === null
        ? NOT_AVAILABLE
        : `${(value * 100).toFixed(1)}% (${hits}/${total})`;

const formatMs = (ms: number | null): string =>
    ms === null ? NOT_AVAILABLE : `${(ms / 1000).toFixed(1)} s`;

const formatUsd = (usd: number | null): string =>
    usd === null ? NOT_AVAILABLE : `$${usd.toFixed(5)}`;

/** The metrics as a Markdown table, ready for the feature README. */
export const scoreTable = (score: EvalScore): string => {
    const rows: [string, string][] = [
        ["Schema match, first attempt", formatRate(score.schemaFirstAttempt)],
        ["Answered, after the retry", formatRate(score.answered)],
        ["Runs that needed the retry", formatRate(score.retried)],
        ["Field accuracy", formatRate(score.fieldAccuracy)],
        ["Line-item accuracy", formatRate(score.itemAccuracy)],
        ["Line items not in the text", String(score.extraItems)],
        ["Hallucination rate", formatRate(score.hallucination)],
        ["Missing fields reported", formatRate(score.missingRecall)],
        ["Unclear values left for review", formatRate(score.flagRecall)],
        ["Salvage rate", formatRate(score.salvage)],
        ["Latency p50", formatMs(score.latencyP50Ms)],
        [`Latency p95 (of ${score.runs})`, formatMs(score.latencyP95Ms)],
        ["Cost per run", formatUsd(score.costPerRunUsd)],
    ];
    return [
        "| Metric | Result |",
        "| --- | --- |",
        ...rows.map(([metric, value]) => `| ${metric} | ${value} |`),
    ].join("\n");
};

const describeGrade = ({
    path,
    verdict,
    status,
    expected,
    actual,
}: PathGrade): string => {
    const wanted =
        expected === undefined ? "" : ` expected ${JSON.stringify(expected)}`;
    const got = actual === undefined ? status : JSON.stringify(actual);
    return `${path}: ${verdict},${wanted} got ${got}`;
};

/**
 * What to read by hand after a run: every grade that is not correct, the
 * reason given for each unclear value, and items that do not match.
 * Fixtures are invented texts, so printing their values is safe.
 */
export const runNotes = (run: EvalRun): string[] => {
    if (run.result === null) return [`no answer: ${run.failure ?? "unknown"}`];
    const { expected, result } = run;
    const items = gradeItems(expected, result);
    const lost = items.expected - items.found;
    return [
        ...gradeFields(expected, result)
            .filter(({ verdict }) => verdict !== "correct")
            .map(describeGrade),
        ...gradeFlags(expected, result).map(
            ({ path, status }) => `${path}: unclear in the text, got ${status}`
        ),
        ...(lost > 0 ? [`${lost} expected line item(s) not found`] : []),
        ...items.extra.map((item) => `extra item: ${JSON.stringify(item)}`),
    ];
};
