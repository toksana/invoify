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

/**
 * Local-date code is only tested where local and UTC days differ: in UTC
 * (the usual CI zone) `new Date("YYYY-MM-DD")` would pass every date test.
 * São Paulo is west of Greenwich and until 2019 started daylight saving at
 * midnight, so one zone covers both the day shift and a day with no 00:00.
 * Set here, before the test workers start, so they inherit it.
 */
process.env.TZ = "America/Sao_Paulo";

export default defineConfig({
    root: repoRoot,
    /**
     * The root tsconfig says `jsx: "preserve"` for Next, which Vite would
     * follow and fail on. Component tests compile JSX with React's automatic
     * runtime instead; a Vite option wins over tsconfig.
     */
    oxc: { jsx: { runtime: "automatic" } },
    resolve: {
        alias: { "@": repoRoot },
    },
    test: {
        environment: "node",
        include: ["features/**/*.test.{ts,tsx}"],
    },
});
