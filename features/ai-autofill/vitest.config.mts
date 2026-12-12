import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/**
 * Unit tests for the AI autofill feature.
 *
 * Kept inside the feature folder so the integration adds no config files to
 * the Invoify root. Offline only: the live eval has its own config and is
 * never matched by this `include`.
 */
const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

export default defineConfig({
    root: repoRoot,
    resolve: {
        alias: { "@": repoRoot },
    },
    test: {
        environment: "node",
        include: ["features/**/*.test.{ts,tsx}"],
    },
});
