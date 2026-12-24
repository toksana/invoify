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
    it("ends as aborted, not timeout, when the caller goes away", async () => {
        // Arrange
        vi.useFakeTimers();
        const caller = new AbortController();
        const seen: AbortSignal[] = [];
        const task = (signal: AbortSignal): Promise<never> => {
            seen.push(signal);
            return never();
        };

        // Act
        const pending = withTimeout(task, BUDGET_MS, caller.signal);
        caller.abort();
        const result = await pending;

        // Assert
        expect(result).toEqual({ status: "aborted" });
        expect(seen[0]?.aborted).toBe(true);
        expect(vi.getTimerCount()).toBe(0);
    });

    it("ends as aborted when the caller left before the task started", async () => {
        // Arrange
        const caller = new AbortController();
        caller.abort();

        // Act
        const result = await withTimeout(never, BUDGET_MS, caller.signal);

        // Assert
        expect(result).toEqual({ status: "aborted" });
    });

    it("still times out when a caller signal is given but stays open", async () => {
        // Arrange
        vi.useFakeTimers();
        const caller = new AbortController();

        // Act
        const pending = withTimeout(never, BUDGET_MS, caller.signal);
        await vi.advanceTimersByTimeAsync(BUDGET_MS);

        // Assert
        expect(await pending).toEqual({ status: "timeout" });
        expect(caller.signal.aborted).toBe(false);
    });

    it("returns the value when the caller stays", async () => {
        // Arrange
        const caller = new AbortController();
        const value = faker.number.int();

        // Act
        const result = await withTimeout(
            async () => value,
            BUDGET_MS,
            caller.signal
        );

        // Assert
        expect(result).toEqual({ status: "ok", value });
    });

    it("stops listening to the caller once the task is done", async () => {
        // Arrange
        const caller = new AbortController();
        const seen: AbortSignal[] = [];

        // Act
        await withTimeout(
            async (signal) => seen.push(signal),
            BUDGET_MS,
            caller.signal
        );
        caller.abort();

        // Assert
        expect(seen[0]?.aborted).toBe(false);
    });
});
