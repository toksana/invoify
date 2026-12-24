import { faker } from "@faker-js/faker";

import type { CallRecord } from "../eval/recorder";
import type { EvalRun } from "../eval/score";
import { answer, expectedResult } from "./evalFactory";
import { emptyWire } from "./wireFactory";

/** Test data for whole eval runs; the parts are in `evalFactory.ts`. */
export const callRecord = (
    overrides: Partial<CallRecord> = {}
): CallRecord => ({
    output: emptyWire(),
    inputTokens: faker.number.int({ min: 1, max: 5000 }),
    outputTokens: faker.number.int({ min: 1, max: 2000 }),
    ...overrides,
});

export const evalRun = (overrides: Partial<EvalRun> = {}): EvalRun => ({
    fixture: "eu-format",
    expected: expectedResult(),
    result: answer(),
    calls: [callRecord()],
    durationMs: faker.number.int({ min: 1, max: 9000 }),
    ...overrides,
});
