import { faker } from "@faker-js/faker";
import { afterEach, describe, expect, it, vi } from "vitest";

import { withTimeout } from "./timeout";

const BUDGET_MS = 1_000;

const never = (): Promise<never> => new Promise(() => {});

afterEach(() => {
    vi.useRealTimers();
});

describe("withTimeout", () => {
    it("returns the task's value and clears its timer", async () => {
        // Arrange
        vi.useFakeTimers();
        const value = faker.lorem.word();

        // Act
        const result = await withTimeout(async () => value, BUDGET_MS);

        // Assert
        expect(result).toEqual({ status: "ok", value });
        expect(vi.getTimerCount()).toBe(0);
    });

    it("times out a task that honours the signal", async () => {
        // Arrange
        vi.useFakeTimers();
        const task = (signal: AbortSignal) =>
            new Promise<string>((_resolve, reject) => {
                signal.addEventListener("abort", () => reject(signal.reason));
            });

        // Act
        const pending = withTimeout(task, BUDGET_MS);
        await vi.advanceTimersByTimeAsync(BUDGET_MS);

        // Assert
        expect(await pending).toEqual({ status: "timeout" });
    });

    it("times out a task that ignores the signal", async () => {
        // Arrange
        vi.useFakeTimers();

        // Act
        const pending = withTimeout(never, BUDGET_MS);
        await vi.advanceTimersByTimeAsync(BUDGET_MS);

        // Assert
        expect(await pending).toEqual({ status: "timeout" });
    });

    it("does not time out one millisecond before the budget", async () => {
        // Arrange
        vi.useFakeTimers();
        const settled = vi.fn();

        // Act
        void withTimeout(never, BUDGET_MS).then(settled);
        await vi.advanceTimersByTimeAsync(BUDGET_MS - 1);

        // Assert
        expect(settled).not.toHaveBeenCalled();
    });

    it("reports a foreign AbortError as an error, not a timeout", async () => {
        // Arrange
        const abortError = new DOMException("aborted", "AbortError");

        // Act
        const result = await withTimeout(async () => {
            throw abortError;
        }, BUDGET_MS);

        // Assert
        expect(result).toEqual({ status: "error", error: abortError });
    });

    it("passes an error from the task through", async () => {
        // Arrange
        const error = new TypeError(faker.lorem.sentence());

        // Act
        const result = await withTimeout(async () => {
            throw error;
        }, BUDGET_MS);

        // Assert
        expect(result).toEqual({ status: "error", error });
    });
});
