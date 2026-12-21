import { describe, expect, it } from "vitest";

import { createRequestSlot } from "./requestSlot";

describe("createRequestSlot", () => {
    it("lets the latest request settle once", () => {
        // Arrange
        const slot = createRequestSlot();
        const signal = slot.start();

        // Act
        const first = slot.settle(signal);
        const second = slot.settle(signal);

        // Assert
        expect([first, second]).toEqual([true, false]);
        expect(signal.aborted).toBe(false);
    });

    it("aborts and drops the old request when a new one starts", () => {
        // Arrange
        const slot = createRequestSlot();
        const old = slot.start();

        // Act
        const latest = slot.start();

        // Assert
        expect(old.aborted).toBe(true);
        expect(slot.settle(old)).toBe(false);
        expect(slot.settle(latest)).toBe(true);
    });

    it("cancels the latest request but still lets its answer settle", () => {
        // Arrange
        const slot = createRequestSlot();
        const signal = slot.start();

        // Act
        slot.abort();

        // Assert
        expect(signal.aborted).toBe(true);
        expect(slot.settle(signal)).toBe(true);
    });

    it("cancels and drops the request on release", () => {
        // Arrange
        const slot = createRequestSlot();
        const signal = slot.start();

        // Act
        slot.release();

        // Assert
        expect(signal.aborted).toBe(true);
        expect(slot.settle(signal)).toBe(false);
    });

    it("does nothing on abort or release with no request", () => {
        // Arrange
        const slot = createRequestSlot();

        // Act
        const run = () => {
            slot.abort();
            slot.release();
        };

        // Assert
        expect(run).not.toThrow();
    });

    it("does not abort a request that already settled", () => {
        // Arrange
        const slot = createRequestSlot();
        const signal = slot.start();
        slot.settle(signal);

        // Act
        slot.abort();
        slot.release();

        // Assert
        expect(signal.aborted).toBe(false);
    });
});
