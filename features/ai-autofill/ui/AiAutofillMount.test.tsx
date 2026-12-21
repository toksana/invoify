import { afterEach, describe, expect, it, vi } from "vitest";

import { render } from "../testing/markup";
import { AiAutofillMount } from "./AiAutofillMount";

afterEach(() => {
    vi.unstubAllEnvs();
});

describe("AiAutofillMount", () => {
    it.each(["false", "", "1", "yes"])(
        "renders nothing with the flag set to %j",
        (value) => {
            // Arrange
            vi.stubEnv("NEXT_PUBLIC_AI_AUTOFILL_ENABLED", value);

            // Act
            const html = render(<AiAutofillMount />);

            // Assert
            expect(html).toBe("");
        }
    );
});
