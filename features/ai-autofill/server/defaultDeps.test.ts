import { faker } from "@faker-js/faker";
import { describe, expect, it, vi } from "vitest";

import { emptyWire, validParty } from "../testing/wireFactory";
import type { WireExtraction } from "../wireSchema";
import { createDefaultDeps } from "./defaultDeps";
import type { Generate } from "./extract";
import { DAILY_MODEL_CALL_CAP } from "./limits";

/** "abc" is not an amount, so the first answer asks for a retry. */
const needsRetry = (): WireExtraction =>
    emptyWire({ sender: validParty(), shipping: "abc" });

const input = () => ({
    text: faker.lorem.paragraph(),
    signal: new AbortController().signal,
});

/** Takes `n` units of the cap, as `n` requests' first calls would. */
const useUp = (tryConsume: () => boolean, n: number): void =>
    Array.from({ length: n }).forEach(() => tryConsume());

describe("createDefaultDeps", () => {
    it("counts the retry against the same daily cap", async () => {
        // Arrange
        const generate = vi.fn<Generate>(async () => needsRetry());
        const deps = createDefaultDeps(generate);
        useUp(deps.dailyCap.tryConsume, DAILY_MODEL_CALL_CAP - 1);

        // Act
        await deps.extract(input());

        // Assert
        expect(generate).toHaveBeenCalledTimes(2);
        expect(deps.dailyCap.tryConsume()).toBe(false);
    });

    it("skips the retry once the cap is used up", async () => {
        // Arrange
        const generate = vi.fn<Generate>(async () => needsRetry());
        const deps = createDefaultDeps(generate);
        useUp(deps.dailyCap.tryConsume, DAILY_MODEL_CALL_CAP);

        // Act
        const result = await deps.extract(input());

        // Assert
        expect(generate).toHaveBeenCalledTimes(1);
        expect(result.invalidFields).toHaveLength(1);
    });
});
