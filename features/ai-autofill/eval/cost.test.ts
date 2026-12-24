import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { DEFAULT_MODEL } from "../server/modelGenerate";
import { costUsd } from "./cost";
import type { TokenCount } from "./cost";

const tokenCount = (overrides: Partial<TokenCount> = {}): TokenCount => ({
    inputTokens: faker.number.int({ min: 1, max: 5000 }),
    outputTokens: faker.number.int({ min: 1, max: 2000 }),
    ...overrides,
});

describe("costUsd", () => {
    it("prices a million input and output tokens of the default model", () => {
        const input = tokenCount({ inputTokens: 1_000_000, outputTokens: 0 });
        const output = tokenCount({ inputTokens: 0, outputTokens: 1_000_000 });

        expect(costUsd(DEFAULT_MODEL, [input])).toBeCloseTo(0.1);
        expect(costUsd(DEFAULT_MODEL, [output])).toBeCloseTo(0.5);
    });

    it("adds up the calls", () => {
        const calls = faker.helpers.multiple(() => tokenCount(), { count: 5 });
        const single = calls.map((call) => costUsd(DEFAULT_MODEL, [call]) ?? 0);

        const total = costUsd(DEFAULT_MODEL, calls);

        expect(total).toBeCloseTo(
            single.reduce((sum, cost) => sum + cost, 0),
            10
        );
    });

    it("is unknown, not zero, without a price or without usage", () => {
        const unreported = tokenCount({ outputTokens: undefined });

        expect(costUsd(`x-${faker.lorem.word()}`, [tokenCount()])).toBeNull();
        expect(costUsd(DEFAULT_MODEL, [tokenCount(), unreported])).toBeNull();
    });
});
