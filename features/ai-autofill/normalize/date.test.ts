import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import {
    MAX_RELATIVE_DAYS,
    addDays,
    isRealIsoDate,
    normalizeDueDate,
    normalizeIsoDate,
} from "./date";

const MS_PER_DAY = 86_400_000;

const randomIso = () =>
    faker.date
        .between({ from: "2000-01-01T00:00:00Z", to: "2099-12-31T00:00:00Z" })
        .toISOString()
        .slice(0, 10);

const due = (
    iso: string | null,
    relativeDays: number | null,
    phrase: string | null = null
) => ({ iso, relativeDays, phrase });

describe("isRealIsoDate", () => {
    it.each(["2026-03-10", "2024-02-29", "2026-12-31"])(
        "accepts %j",
        (value) => {
            // Arrange & Act & Assert
            expect(isRealIsoDate(value)).toBe(true);
        }
    );

    it.each([
        "2026-02-29",
        "2026-02-30",
        "2026-13-01",
        "2026-3-10",
        "10.03.2026",
        "2026-03-10T00:00:00Z",
        "",
    ])("rejects %j", (value) => {
        // Arrange & Act & Assert
        expect(isRealIsoDate(value)).toBe(false);
    });
});

describe("addDays", () => {
    it.each([
        ["2026-01-31", 30, "2026-03-02"],
        ["2024-02-28", 1, "2024-02-29"],
        ["2026-12-31", 1, "2027-01-01"],
        ["2026-03-28", 2, "2026-03-30"],
        ["2026-03-10", 0, "2026-03-10"],
    ])("%s + %i days is %s", (iso, days, expected) => {
        // Arrange & Act & Assert
        expect(addDays(iso, days)).toBe(expected);
    });

    it("moves exactly N calendar days for random dates and terms", () => {
        // Arrange
        const cases = faker.helpers.multiple(
            () => ({
                iso: randomIso(),
                days: faker.number.int({ min: 0, max: MAX_RELATIVE_DAYS }),
            }),
            { count: 200 }
        );

        // Act
        const results = cases.map(({ iso, days }) => addDays(iso, days));

        // Assert
        results.forEach((result, index) => {
            const { iso, days } = cases[index];
            expect(isRealIsoDate(result)).toBe(true);
            expect((Date.parse(result) - Date.parse(iso)) / MS_PER_DAY).toBe(
                days
            );
        });
    });
});

describe("normalizeIsoDate", () => {
    it("keeps a real date, trimmed", () => {
        // Arrange
        const iso = randomIso();

        // Act & Assert
        expect(normalizeIsoDate(` ${iso} `)).toEqual({
            status: "ok",
            value: iso,
        });
    });

    it.each([null, "", "   "])("reports %j as missing", (raw) => {
        // Arrange & Act & Assert
        expect(normalizeIsoDate(raw)).toEqual({ status: "missing" });
    });

    it("rejects a non-existent day", () => {
        // Arrange & Act & Assert
        expect(normalizeIsoDate("2026-02-30").status).toBe("invalid");
    });
});

describe("normalizeDueDate", () => {
    it.each([null, "", "   "])(
        "is missing when the date is %j and no term is stated",
        (iso) => {
            // Arrange & Act & Assert
            expect(normalizeDueDate(due(iso, null), null)).toEqual({
                status: "missing",
            });
        }
    );

    it.each(["", "   "])(
        "keeps the term when the date is the blank %j",
        (iso) => {
            // Arrange & Act
            const result = normalizeDueDate(due(iso, 30, "Net 30"), null);

            // Assert
            expect(result).toEqual({
                status: "ok",
                value: { kind: "relative", days: 30, phrase: "Net 30" },
            });
        }
    );

    it("trims the explicit date", () => {
        // Arrange
        const iso = randomIso();

        // Act
        const result = normalizeDueDate(due(` ${iso} `, null), null);

        // Assert
        expect(result).toEqual({ status: "ok", value: { kind: "date", iso } });
    });

    it.each([0, MAX_RELATIVE_DAYS])("accepts a term of %i days", (days) => {
        // Arrange & Act
        const result = normalizeDueDate(due(null, days), null);

        // Assert
        expect(result).toEqual({
            status: "ok",
            value: { kind: "relative", days, phrase: null },
        });
    });

    it("keeps a relative term with its phrase for the client to compute", () => {
        // Arrange
        const phrase = "Net 30";

        // Act
        const result = normalizeDueDate(due(null, 30, phrase), null);

        // Assert
        expect(result).toEqual({
            status: "ok",
            value: { kind: "relative", days: 30, phrase },
        });
    });

    it("keeps an explicit date", () => {
        // Arrange
        const iso = randomIso();

        // Act & Assert
        expect(normalizeDueDate(due(iso, null), null)).toEqual({
            status: "ok",
            value: { kind: "date", iso },
        });
    });

    it("accepts a date and a term that agree with the issue date", () => {
        // Arrange
        const issue = randomIso();
        const days = faker.number.int({ min: 0, max: MAX_RELATIVE_DAYS });

        // Act
        const result = normalizeDueDate(due(addDays(issue, days), days), issue);

        // Assert
        expect(result).toEqual({
            status: "ok",
            value: { kind: "date", iso: addDays(issue, days) },
        });
    });

    it("is ambiguous when the date contradicts the term", () => {
        // Arrange
        const issue = randomIso();

        // Act
        const result = normalizeDueDate(due(addDays(issue, 14), 30), issue);

        // Assert
        expect(result.status).toBe("ambiguous");
    });

    it("is ambiguous for any due date before the issue date", () => {
        // Arrange
        const cases = faker.helpers.multiple(
            () => {
                const issue = randomIso();
                const daysBefore = faker.number.int({ min: 1, max: 1_000 });
                return { issue, iso: addDays(issue, -daysBefore) };
            },
            { count: 100 }
        );

        // Act
        const results = cases.map(({ issue, iso }) =>
            normalizeDueDate(due(iso, null), issue)
        );

        // Assert
        results.forEach((result) => {
            expect(result.status).toBe("ambiguous");
        });
    });

    it("accepts a due date on the issue date itself", () => {
        // Arrange
        const issue = randomIso();

        // Act
        const result = normalizeDueDate(due(issue, null), issue);

        // Assert
        expect(result).toEqual({
            status: "ok",
            value: { kind: "date", iso: issue },
        });
    });

    it("prefers the explicit date when the issue date is unknown", () => {
        // Arrange & Act
        const result = normalizeDueDate(due("2026-04-09", 30), null);

        // Assert
        expect(result).toEqual({
            status: "ok",
            value: { kind: "date", iso: "2026-04-09" },
        });
    });

    it.each([-1, 7.5, MAX_RELATIVE_DAYS + 1])(
        "keeps a real stated date when the term (%d) is out of range",
        (days) => {
            // Arrange
            const issueIso = randomIso();
            const iso = addDays(issueIso, 10);

            // Act
            const result = normalizeDueDate(due(iso, days), issueIso);

            // Assert
            expect(result).toEqual({
                status: "ok",
                value: { kind: "date", iso },
            });
        }
    );

    it("still finds a stated date before the issue date when the term is out of range", () => {
        // Arrange
        const issueIso = randomIso();
        const iso = addDays(issueIso, -1);

        // Act
        const result = normalizeDueDate(
            due(iso, MAX_RELATIVE_DAYS + 1),
            issueIso
        );

        // Assert
        expect(result.status).toBe("ambiguous");
    });

    it.each([
        ["a non-existent date", due("2026-02-30", null)],
        ["a negative term", due(null, -1)],
        ["a fractional term", due(null, 7.5)],
        ["a term over the maximum", due(null, MAX_RELATIVE_DAYS + 1)],
    ])("rejects %s", (_label, input) => {
        // Arrange & Act & Assert
        expect(normalizeDueDate(input, null).status).toBe("invalid");
    });
});
