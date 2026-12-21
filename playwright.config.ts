import { defineConfig, devices } from "@playwright/test";

/**
 * Smoke-test configuration.
 *
 * These tests exist because round 2 shipped an infinite render loop that both
 * `tsc` and ESLint passed cleanly — the page was dead and nothing in CI knew.
 * The goal here is not coverage; it is a tripwire for "the app still runs".
 *
 * It builds and serves the production bundle rather than running `next dev`,
 * so the tests exercise what actually ships.
 */
export default defineConfig({
    testDir: "./e2e",
    // The suite is small; running it serially keeps the single dev server sane
    // and makes failures easier to read.
    workers: 1,
    fullyParallel: false,
    forbidOnly: !!process.env.CI,
    retries: process.env.CI ? 1 : 0,
    reporter: process.env.CI ? "github" : "list",

    use: {
        baseURL: "http://127.0.0.1:3000",
        trace: "on-first-retry",
    },

    projects: [
        {
            name: "desktop",
            use: {
                ...devices["Desktop Chrome"],
                viewport: { width: 1440, height: 900 },
            },
        },
        {
            /*
             * The mobile layout is signed off and must not regress, so it is a
             * first-class target rather than an afterthought.
             *
             * Chromium with an explicit 375x812 viewport rather than a named
             * iPhone device: the iPhone presets run on WebKit, which is a second
             * browser download for everyone and for CI, and 375 is the width the
             * existing overflow audit is specified against.
             */
            name: "mobile",
            use: {
                ...devices["Desktop Chrome"],
                viewport: { width: 375, height: 812 },
                isMobile: true,
                hasTouch: true,
                deviceScaleFactor: 2,
            },
        },
    ],

    webServer: {
        command: "npm run build && npm run start",
        url: "http://127.0.0.1:3000/en",
        reuseExistingServer: !process.env.CI,
        // A cold build plus a Chromium launch is slow on a cold cache.
        timeout: 5 * 60 * 1000,
        stdout: "pipe",
        stderr: "pipe",
        env: {
            /*
             * The AI autofill panel is mounted for every test, so the smoke
             * tests (render loop, 375px overflow) also cover the page with it.
             * A NEXT_PUBLIC_ variable is inlined by `next build`, which is why
             * it goes to the server command and not to the tests.
             */
            NEXT_PUBLIC_AI_AUTOFILL_ENABLED: "true",
            /*
             * The endpoint stays off: e2e/ai-autofill.spec.ts mocks it in the
             * browser, so a missed mock answers 404 instead of calling the
             * model with a developer's key from .env.local.
             */
            AI_AUTOFILL_ENABLED: "false",
        },
    },
});
