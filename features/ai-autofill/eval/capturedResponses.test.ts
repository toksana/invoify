import { describe, expect, it } from "vitest";

import { toAutofillResult } from "../schema";
import { FIXTURE_NAMES, loadFixture, loadResponse } from "../testing/fixtures";
import { gradeFields, gradeFlags, gradeItems } from "./grade";
import type { PathGrade } from "./grade";

const isIncorrect = ({ verdict }: PathGrade): boolean => verdict !== "correct";

/** Real model answers through our own parsing, with no model call. */
describe.each(FIXTURE_NAMES)("captured answer for %s", (name) => {
    const { expected } = loadFixture(name);

    it("parses to the expected fields", () => {
        const result = toAutofillResult(loadResponse(name));

        const incorrect = [
            ...gradeFields(expected, result),
            ...gradeFlags(expected, result),
        ].filter(isIncorrect);

        expect(incorrect).toEqual([]);
    });

    it("parses to the expected line items", () => {
        const result = toAutofillResult(loadResponse(name));

        const grade = gradeItems(expected, result);

        expect(grade).toEqual({
            expected: expected.items.length,
            found: expected.items.length,
            extra: [],
        });
    });
});
