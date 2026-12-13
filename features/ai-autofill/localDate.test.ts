import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { isoToLocalDate, localIsoDate } from "./localDate";
import { isStartOfLocalDay } from "./testing/localDay";

const randomIso = (): string =>
    faker.date
        .between({ from: "1960-01-01", to: "2060-12-31" })
        .toISOString()
        .slice(0, 10);

describe("isoToLocalDate", () => {
    it("lands on the first moment of the same local day", () => {
        // Arrange
        const isos = faker.helpers.multiple(randomIso, { count: 200 });

        // Act
        const dates = isos.map(isoToLocalDate);

        // Assert
        dates.forEach((date, index) => {
            expect(localIsoDate(date)).toBe(isos[index]);
            expect(isStartOfLocalDay(date)).toBe(true);
        });
    });

    it("handles a day with no local midnight (DST gap in São Paulo)", () => {
        // Arrange & Act
        const date = isoToLocalDate("2018-11-04");

        // Assert
        expect(localIsoDate(date)).toBe("2018-11-04");
        expect(isStartOfLocalDay(date)).toBe(true);
    });

    it("keeps two-digit years as written", () => {
        // Arrange & Act
        const date = isoToLocalDate("0099-03-01");

        // Assert
        expect(date.getFullYear()).toBe(99);
    });

    it.each(["2026-02-30", "2026-13-01", "01.12.2026", ""])(
        "rejects %j",
        (iso) => {
            // Arrange & Act
            const convert = () => isoToLocalDate(iso);

            // Assert
            expect(convert).toThrow(RangeError);
        }
    );
});

describe("localIsoDate", () => {
    it("reads the local calendar day, not the UTC one", () => {
        // Arrange: one minute before local midnight.
        const lateEvening = new Date(2026, 11, 31, 23, 59);

        // Act
        const iso = localIsoDate(lateEvening);

        // Assert
        expect(iso).toBe("2026-12-31");
    });

    it("zero-pads month and day", () => {
        // Arrange
        const date = new Date(2026, 0, 5);

        // Act
        const iso = localIsoDate(date);

        // Assert
        expect(iso).toBe("2026-01-05");
    });
});
