import { fileURLToPath } from "node:url";

import { defineConfig } from "vitest/config";

/**
 * The live eval (`npm run eval:ai`): real, paid model calls. It has its own
 * config and file suffix so `npm test` and CI can never pick it up.
 */
const repoRoot = fileURLToPath(new URL("../../..", import.meta.url));

export default defineConfig({
    root: repoRoot,
    resolve: {
        alias: { "@": repoRoot },
    },
    test: {
        environment: "node",
        include: ["features/ai-autofill/eval/*.live.ts"],
    },
});
