import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { MAX_TEXT_CHARS } from "../protocol";
import {
    MAX_BODY_BYTES,
    createDailyCap,
    secondsUntilNextUtcDay,
    utcDayKey,
} from "./limits";

const MS_PER_DAY = 86_400_000;

const consumeTimes = (cap: { tryConsume: () => boolean }, times: number) =>
    Array.from({ length: times }, () => cap.tryConsume());

describe("createDailyCap", () => {
    it("allows exactly `limit` requests per UTC day for random limits", () => {
        // Arrange
        const limits = faker.helpers.multiple(
            () => faker.number.int({ min: 0, max: 50 }),
            { count: 20 }
        );
        const fixedNow = () => new Date("2026-03-10T12:00:00Z");

        // Act
        const allowedCounts = limits.map((limit) => {
            const cap = createDailyCap(limit, fixedNow);
            return consumeTimes(cap, limit + 5).filter(Boolean).length;
        });

        // Assert
        expect(allowedCounts).toEqual(limits);
    });

    it("resets on the next UTC day, not after 24 hours", () => {
        // Arrange
        let now = new Date("2026-03-10T23:59:59Z");
        const cap = createDailyCap(1, () => now);
        cap.tryConsume();

        // Act
        const sameDay = cap.tryConsume();
        now = new Date("2026-03-11T00:00:00Z");
        const nextDay = cap.tryConsume();

        // Assert
        expect(sameDay).toBe(false);
        expect(nextDay).toBe(true);
    });

    it("rejects everything when the limit is zero", () => {
        // Arrange
        const cap = createDailyCap(0);

        // Act & Assert
        expect(cap.tryConsume()).toBe(false);
    });
});

describe("secondsUntilNextUtcDay", () => {
    it("is a full day at midnight and 1 second before it", () => {
        // Arrange
        const midnight = new Date("2026-03-10T00:00:00Z");
        const lastSecond = new Date("2026-03-10T23:59:59Z");

        // Act & Assert
        expect(secondsUntilNextUtcDay(midnight)).toBe(86_400);
        expect(secondsUntilNextUtcDay(lastSecond)).toBe(1);
    });

    it("is within (0, 1 day] for random times, also before 1970", () => {
        // Arrange
        const dates = [
            ...faker.helpers.multiple(() => faker.date.anytime(), {
                count: 100,
            }),
            ...faker.helpers.multiple(
                () =>
                    faker.date.between({
                        from: "1900-01-01T00:00:00Z",
                        to: "1969-12-31T23:59:59Z",
                    }),
                { count: 100 }
            ),
        ];

        // Act
        const seconds = dates.map(secondsUntilNextUtcDay);

        // Assert
        seconds.forEach((value) => {
            expect(value).toBeGreaterThan(0);
            expect(value).toBeLessThanOrEqual(86_400);
        });
    });

    it("lands in the first second of the next UTC day", () => {
        // Arrange
        const dates = faker.helpers.multiple(() => faker.date.anytime(), {
            count: 100,
        });

        // Act
        const landings = dates.map(
            (date) => date.getTime() + secondsUntilNextUtcDay(date) * 1000
        );

        // Assert
        landings.forEach((landing, index) => {
            const dayAfter = new Date(dates[index].getTime() + MS_PER_DAY);
            expect(landing % MS_PER_DAY).toBeLessThan(1000);
            expect(utcDayKey(new Date(landing))).toBe(utcDayKey(dayAfter));
        });
    });
});

describe("body size cap", () => {
    it.each([
        [
            "raw 4-byte UTF-8",
            JSON.stringify({ text: "😀".repeat(MAX_TEXT_CHARS) }),
        ],
        [
            "\\u-escaped surrogate pairs",
            `{"text":"${"\\ud83d\\ude00".repeat(MAX_TEXT_CHARS)}"}`,
        ],
        [
            "escaped control characters",
            JSON.stringify({ text: "\u0001".repeat(MAX_TEXT_CHARS) }),
        ],
    ])("fits the maximum text as %s", (_label, body) => {
        // Arrange & Act
        const bytes = Buffer.byteLength(body);

        // Assert
        expect(bytes).toBeLessThanOrEqual(MAX_BODY_BYTES);
    });
});
