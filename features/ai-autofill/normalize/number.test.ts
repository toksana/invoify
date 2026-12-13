import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { documentDecimalHint, parseAmount } from "./number";
import type { DecimalSeparator } from "./number";

/**
 * Number formats the pasted text may use, with their decimal separator:
 * every invoify UI locale, plus formats invoices arrive in that the UI does
 * not offer.
 */
const LOCALES: ReadonlyArray<[string, DecimalSeparator]> = [
    ["ar", "."],
    ["az", ","],
    ["ca", ","],
    ["de", ","],
    ["en", "."],
    ["es", ","],
    ["fr", ","],
    ["he", "."],
    ["id", ","],
    ["it", ","],
    ["ja", "."],
    ["nb-NO", ","],
    ["nn-NO", ","],
    ["pl", ","],
    ["pt-BR", ","],
    ["sr", ","],
    ["tr", ","],
    ["zh-CN", "."],
    // Not UI locales: apostrophe grouping, Indian lakh/crore grouping.
    ["de-CH", "."],
    ["en-IN", "."],
];

const format = (value: number, locale: string, fractionDigits: number) =>
    // Latin digits: Arabic-Indic ones are out of scope and rejected.
    new Intl.NumberFormat(`${locale}-u-nu-latn`, {
        minimumFractionDigits: fractionDigits,
        maximumFractionDigits: fractionDigits,
    }).format(value);

const randomCents = () =>
    faker.number.float({ min: -9_999_999, max: 9_999_999, fractionDigits: 2 });

const randomLocale = () => faker.helpers.arrayElement(LOCALES);

describe("parseAmount", () => {
    it.each([
        ["1.200,50 €", 1200.5],
        ["$1,200.50", 1200.5],
        ["1 200,50", 1200.5],
        ["1’200.50 CHF", 1200.5],
        ["12,34,567.89", 1234567.89],
        ["1,20,000", 120000],
        ["1,200,000", 1200000],
        ["1.200.000", 1200000],
        ["10%", 10],
        ["7,5 %", 7.5],
        ["0.5", 0.5],
        [".5", 0.5],
        ["1.2345", 1.2345],
        ["42", 42],
        ["-15.00", -15],
        ["- 15", -15],
        ["−15,00", -15],
        ["\u200E-5.00", -5],
        ["EUR 99", 99],
        ["0.500", 0.5],
        [".500", 0.5],
        ["0,250 €", 0.25],
        ["1234.567", 1234.567],
        ["1234,567", 1234.567],
        ["1 200,500", 1200.5],
    ])("reads %j as %d", (raw, expected) => {
        // Arrange & Act
        const result = parseAmount(raw, null);

        // Assert
        expect(result).toEqual({ status: "ok", value: expected });
    });

    it.each([
        "",
        "abc",
        "€",
        "10-20",
        "1,2,3",
        "1.20.000",
        "1.200,50.3",
        "0,500,000",
        "2 x 100",
        "1e5",
        "1 200,50 € / 3 pcs",
        "12 34,5",
        "1 2 3",
        "(15.00)",
        "($1,200.50)",
    ])("rejects %j as invalid", (raw) => {
        // Arrange & Act
        const result = parseAmount(raw, null);

        // Assert
        expect(result.status).toBe("invalid");
    });

    it("rejects any text with two amounts in it", () => {
        // Arrange
        const texts = faker.helpers.multiple(
            () => {
                const [locale] = randomLocale();
                const first = format(randomCents(), locale, 2);
                const second = format(randomCents(), locale, 2);
                return `${first} ${faker.word.sample()} ${second}`;
            },
            { count: 300 }
        );

        // Act
        const results = texts.map((text) => parseAmount(text, null));

        // Assert
        results.forEach((result) => {
            expect(result.status).toBe("invalid");
        });
    });

    it.each(["1.200", "1,200", "€1.200", "1,200 USD"])(
        "reports %j as ambiguous without a document hint",
        (raw) => {
            // Arrange & Act
            const result = parseAmount(raw, null);

            // Assert
            expect(result.status).toBe("ambiguous");
        }
    );

    it.each([
        ["1.200", ",", 1200],
        ["1.200", ".", 1.2],
        ["1,200", ".", 1200],
        ["1,200", ",", 1.2],
        ["0.500", ",", 0.5],
        [".500", ",", 0.5],
        ["1234.567", ",", 1234.567],
        ["1234,567", ".", 1234.567],
    ] as const)("reads %j with hint %j as %d", (raw, hint, expected) => {
        // Arrange & Act
        const result = parseAmount(raw, hint);

        // Assert
        expect(result).toEqual({ status: "ok", value: expected });
    });

    it("reads any amount with cents in any listed locale without a hint", () => {
        // Arrange
        const cases = faker.helpers.multiple(
            () => ({
                value: randomCents(),
                locale: randomLocale()[0],
            }),
            { count: 300 }
        );

        // Act
        const results = cases.map(({ value, locale }) =>
            parseAmount(format(value, locale, 2), null)
        );

        // Assert
        results.forEach((result, index) => {
            expect(result).toEqual({ status: "ok", value: cases[index].value });
        });
    });

    it("reads whole thousands correctly once the locale's hint is known", () => {
        // Arrange
        const cases = faker.helpers.multiple(
            () => ({
                value: faker.number.int({ min: 1_000, max: 999_999 }),
                locale: randomLocale(),
            }),
            { count: 300 }
        );

        // Act
        const results = cases.map(({ value, locale: [name, hint] }) =>
            parseAmount(format(value, name, 0), hint)
        );

        // Assert
        results.forEach((result, index) => {
            expect(result).toEqual({ status: "ok", value: cases[index].value });
        });
    });

    it("reads amounts below 1 with 3 decimals whatever the hint", () => {
        // Arrange
        const cases = faker.helpers.multiple(
            () => ({
                value: faker.number.float({
                    min: 0.001,
                    max: 0.999,
                    fractionDigits: 3,
                }),
                locale: randomLocale()[0],
                hint: faker.helpers.arrayElement([".", ",", null] as const),
            }),
            { count: 300 }
        );

        // Act
        const results = cases.map(({ value, locale, hint }) =>
            parseAmount(format(value, locale, 3), hint)
        );

        // Assert
        results.forEach((result, index) => {
            expect(result).toEqual({ status: "ok", value: cases[index].value });
        });
    });
});

describe("documentDecimalHint", () => {
    it.each([
        [["1.200,50 €", "3"], ","],
        [["$1,200.50", "1,200"], "."],
        [["1,200,000"], "."],
        [["1.200.000", "1.200"], ","],
        [["0,5"], ","],
        [["0,500", "1.200"], ","],
        [["1234.567", "1,200"], "."],
    ] as const)("finds the decimal separator in %j", (raws, expected) => {
        // Arrange & Act
        const hint = documentDecimalHint(raws);

        // Assert
        expect(hint).toBe(expected);
    });

    it.each([
        [[]],
        [["1.200", "1,200", "42"]],
        [["1.200,50", "1,200.50"]],
        [["abc", "1.20.000"]],
    ])("has no hint for %j", (raws) => {
        // Arrange & Act
        const hint = documentDecimalHint(raws);

        // Assert
        expect(hint).toBeNull();
    });

    it("agrees with the locale of a document written in one locale", () => {
        // Arrange
        const documents = faker.helpers.multiple(
            () => {
                const [locale, separator] = randomLocale();
                const raws = faker.helpers.multiple(
                    () => format(randomCents(), locale, 2),
                    { count: { min: 1, max: 5 } }
                );
                return { raws, separator };
            },
            { count: 100 }
        );

        // Act
        const hints = documents.map(({ raws }) => documentDecimalHint(raws));

        // Assert
        hints.forEach((hint, index) => {
            expect(hint).toBe(documents[index].separator);
        });
    });
});
