# PLAN.md — Isolated AI Invoice Autofill for Invoify

Living spec for this fork. Decisions taken after inspecting the Invoify codebase are recorded in the [Decision log](#decision-log); when a later change alters a decision, this file is updated in the same commit.

## Goal

Add an isolated, opt-in feature that converts pasted client text (email or message) into structured draft values inside the existing Invoify form without altering form submission, PDF generation, or storage logic.

## Baseline & Footprint

- Fork: `toksana/invoify`, identical to `al1abb/invoify@master` at the start of work.
- Baseline tag: **`baseline-upstream`** (= `upstream/master` at `3859b3c`). All work happens on `feat/ai-autofill`.
- Footprint metric: `git diff --stat baseline-upstream...HEAD`, reported separately for the feature (`features/ai-autofill/`, `app/api/ai-autofill/`) and for existing Invoify files.

## Integration Boundaries

- **All new logic** lives in `features/ai-autofill/` and a single server endpoint `app/api/ai-autofill/route.ts`.
- **Existing Invoify files** receive minimal mount/wiring edits only:
  - `app/components/invoice/InvoiceForm.tsx` — mounts `<AiAutofillMount />` (renders nothing when the flag is off).
  - `DatePickerFormField.tsx`, `CurrencySelector.tsx` — one `data-field={name}` attribute each on the trigger element, so the highlight can target controls that have no `name` attribute in the DOM.
  - `package.json` / lockfile (dependencies, `test` script, `lint` script extended to `features/`), `.github/workflows/ci.yml` (unit-test step), `README.md` (short section linking to the feature docs).
- **No prop wiring:** the form already lives in a `FormProvider` (`contexts/Providers.tsx`), so the autofill adapter reads `setValue` / `getValues` / `watch` through `useFormContext()`.
- **Zero auto-submit & prompt-injection containment:** the model has no tools, cannot write to storage or trigger invoice submission/export, and its output is strictly constrained to the extraction schema. The panel only calls `setValue`.
- **Kill switch:** `AI_AUTOFILL_ENABLED` (server) and `NEXT_PUBLIC_AI_AUTOFILL_ENABLED` (client), read by a small helper in `features/ai-autofill/flags.ts` (strict `"true"`). When disabled, the UI is hidden and the endpoint returns `404` before reading the body.

## Architecture (4 Layers)

1. **Server LLM call (`features/ai-autofill/server/extract.ts`)** — receives raw text and the currency allow-list; calls the model through the **Vercel AI SDK** (`ai` + `@ai-sdk/anthropic`, default `claude-haiku-5-5`, overridable via `AI_AUTOFILL_MODEL`) with structured output, under a shared timeout, with at most one validation retry. The model call is injected (`generate`) so the retry logic is testable offline.
2. **Zod parsing & normalization (`features/ai-autofill/schema.ts` + `normalize/*`)** — single owner of raw LLM response parsing, deterministic number/currency/date normalization, per-field/per-item `safeParse` salvaging, and missing/ambiguous field reporting.
   - The model receives a **permissive wire schema** (`wireSchema.ts`): every leaf `.nullable()`, numbers as **raw strings** exactly as written (`"1.200,50 €"`). The AI SDK validates whole objects, so strict rules live in our per-field parser instead.
3. **Pure form mapper (`features/ai-autofill/mapper.ts`)** — pure value transfer from the validated payload into Invoify form paths and line items, plus the due date from a relative term against the user's local date (no React, no network, no re-implementation of parsing rules).
4. **Form adapter & state (`features/ai-autofill/applyToForm.ts`)** — applies mapped values via `setValue`, writes line items with `setValue("details.items", …)` (replace or append), tracks `aiSuggested` paths in module state, clears stale marks via `watch` value comparison, and exposes `"Not found"` / `"Ambiguous"` / `"Invalid"` indicators.

## Target Fields & Normalization Rules

- **Scalar fields (nullable when absent in source text):**
  - Sender & client details: name, email, phone, address, city, zip, country.
  - Invoice metadata: invoice number, issue date, due date, currency code, payment terms / notes.
  - Adjustments: discount (amount or percent), tax (amount or percent), shipping.
- **Line items:**
  - `name`, `description`, `quantityRaw` / `quantity`, `unitPriceRaw` / `unitPrice`; `total = quantity × unitPrice`.
  - An item is returned only when name, quantity and unit price are all valid; otherwise it is left out and each bad part is reported as `items[i].<field>` (source index; deliberately not a form path, so the panel never highlights an unrelated form row). No stated quantity means 1.
  - If existing rows are non-empty, require explicit user choice: **Replace current rows** or **Append rows**. Both are a single `setValue("details.items", rows)` call (append = current rows + new rows).
- **Charges (tax / discount / shipping):** `ChargesContext` syncs its switches and amount types from the form in an effect keyed on the amount, so the adapter sets `*.amountType` **before** `*.amount`.
- **Number parsing & ambiguous numbers (`normalize/number.ts`):**
  - Both separators present → the last one is the decimal separator.
  - Single separator followed by 1–2 digits → decimal separator.
  - Single separator followed by **exactly 3 digits** → resolved by a document-level hint: the decimal separator that the other unambiguous numbers in the same extraction agree on (`1.200,50 €`, `1,200,000`). No evidence or conflicting evidence → the field is **`ambiguous`** and is not filled (manual confirmation required). Currency-symbol placement alone is not used as a hint.
  - Spaces, NBSP and apostrophes are grouping only (`1 200,50`, `1’200.50`) and must group the integer part by 3; Indian grouping (`12,34,567.89`) is accepted with commas.
  - A single separator that cannot group thousands is decimal whatever the hint: `0.500`, `.500`, `1234.567`.
  - An amount string holds exactly one number. Two numbers (`2 x 100`, `1e5`), bad space grouping (`12 34,5`) or an amount in parentheses (`(15.00)`, accounting negative) → `invalid`, never guessed. The typographic minus `−` (U+2212, nb-NO) is a minus.
- **Dates & relative terms (`normalize/date.ts`):**
  - Invoify stores only concrete dates (`dueDate` is a date picker); `"Net 30"` exists only as free text in `paymentTerms`, and Invoify never derives the due date from it.
  - The model returns `dueDate` as either `{iso}` or `{relativeDays}` (`"Net 30"` → 30, `"payment due in two weeks"` → 14) — **it never computes dates**.
  - The server returns the relative term as is; the client mapper (layer 3) computes `dueDate = (issueDate ?? localToday) + N`, where `localToday` is the user's calendar date in the browser. The server never needs "today", so there is no client date to send or validate; the panel shows it as _computed from "Net 30"_. `paymentTerms` receives the original phrase verbatim.
  - An explicit due date that contradicts a stated term, or comes before the issue date → `ambiguous`.
  - A blank or whitespace-only date is missing, not invalid, so a stated term still survives an empty `iso`.
- **Currency allow-list (`normalize/currency.ts`):**
  - The allow-list is what Invoify's currency dropdown offers. The dropdown loads its list from openexchangerates in the browser; on the server that list equals the keys of `public/assets/data/currencies.json` (already used server-side for the amount in words) plus `SLE`, `XCG`, `ZWG`, listed in code.
  - `Intl.supportedValuesOf("currency")` is not used: it lacks 12 dropdown codes (`BTC`, `XAU`, …), adds `XSU`, and changes with Node's ICU version.
  - Missing → `"Not found"`; not in the allow-list → `invalid` (unsupported currency). Never guessed.

## Server Guardrails, Privacy & Failure Policy

- **Request order (`server/handler.ts`):** flag off → `404` (body not read) → `resolveCallerContext(req)` → per-IP rate limit (`429` + `Retry-After`, body not read) → body cap / JSON shape (`400`/`413`) → empty text (`400`) → text over `12_000` characters (`413`) → global daily cap (`429`) → model call (`504` on timeout, `502` on provider error). The daily cap is a spend limit, so only valid input that will reach the model consumes it. The body cap reads the stream and stops past the limit, also without `Content-Length`.
- **Why 12 000 characters:** a cost / latency / abuse guard, not a context-window limit. A client invoice email is typically 0.5–4k characters; 12k leaves room for a long thread with quotes and signatures while rejecting pasted contracts or logs. Counted in code points (`Array.from(text).length`). An initial estimate: the live eval reports input length and tokens per fixture to revisit it.
- **Caller context seam:** `resolveCallerContext(req)` returns the client IP in this standalone demo (reuses `getClientKey` from `lib/server/rateLimit.ts`); documented extension point for `userId` / `orgId` and permission checks in multi-tenant SaaS.
- **Privacy & logging:** the UI shows a clear notice (`"Text is sent to Anthropic"`), and **raw pasted text is never logged** on the server or in analytics — logs carry only lengths, timings and counts. Every answer except the kill switch's `404` writes one line: `outcome` (`ok`, `bad_request`, `payload_too_large`, `rate_limited`, `daily_cap`, `timeout`, `error`; slice 5 adds `client_aborted`, `validation_retry_failed`), HTTP `status`, `textLength` (code points), `durationMs`, `errorName`. Never the text, names, emails or bank details from it, the caller's IP or a hash of it.
- **Rate & spend limits:** reuse `rateLimit()` from `lib/server/rateLimit.ts` for the per-IP window (10 requests / 60 s, keys prefixed `ai-autofill:`); a separate global daily counter (300 model calls per UTC day). The input reader is the feature's own (`server/input.ts`): `lib/server/validateRequest.ts#parseJsonBody` reports invoice-specific errors. `README` documents that in-memory counters reset on serverless cold starts and map to Redis/KV in production.
- **Time budget & single retry:** `export const maxDuration = 30` (same order as the existing `api/invoice/*` routes); a single `AbortController` budget of 25 s covers the initial structured-output call and at most one retry. AI SDK transport retries are disabled (`maxRetries: 0`) so the budget stays predictable. The retry is triggered by `NoObjectGeneratedError` or by per-field validation issues, and appends the formatted `ZodError` issues to the prompt. The UI shows an explicit `"Processing..."` state.
- **Field-level & item-level partial salvage:** each scalar field and each line item is validated individually via `safeParse`, so valid fields/items survive even when the retry fails; the response carries `values` (keyed by form path), `items`, `invalidFields` / `ambiguousFields` (`{ path, reason }`) and `missingFields`. Scalar fields and item parts are checked with Invoify's own `InvoiceSchema` / `ItemSchema` validators, so an applied value always passes the form. Nothing overwrites existing user input without an explicit apply.

## UI States & Low-Diff Marking Strategy

- **Highlight without editing inputs:** `FormInput`, `FormTextarea` and `ChargeInput` spread RHF's `field`, so their DOM nodes already carry `name="sender.name"`, `name="details.items[0].quantity"`, etc. The panel renders one `<style>` element built by a pure helper (`ui/highlightCss.ts`) with selectors `[name="…"], [data-field="…"]` (escaped with `CSS.escape`).
- **Date picker & currency select:** they have no `name` in the DOM, so each gets a generic `data-field={name}` attribute (one line per component). This attribute knows nothing about AI: shared components never import feature code, and it doubles as a stable e2e selector.
- **Clearing marks:** a path stays marked while its form value still equals the applied value (`watch` comparison); the first user edit clears it.
- **"Filled by AI" summary list** in the panel: values, _computed from…_ notes, and fields on wizard steps that are currently unmounted (the wizard renders only the active step).
- **Before / After flow:**
  - **Before:** standard manual Invoify form entry.
  - **After:** paste text → `"Processing..."` → preview/apply → `"AI suggested"` highlight (cleared on edit) + `"Not found in text: ..."` and ambiguous-field warnings.

## Test Fixtures & Verification

- **Fixtures in `features/ai-autofill/fixtures/`:**
  1. `eu-format.txt` — European decimal/thousands separators (`1.200,50 €`), VAT, due date.
  2. `us-format.txt` — US currency format (`$1,200.50`), multiple line items, flat discount.
  3. `partial-details.txt` — Missing address, invoice number, and due date (verifies nullable handling and missing-field banner).
  4. `ambiguous-tax.txt` — Conflicting tax/discount wording (verifies manual review warning and zero auto-submit).
  5. `ambiguous-number.txt` — Ambiguous `"1.200"` / `"1,200"` values without cents and relative due dates (`"Net 30"`, `"payment due in two weeks"`).
  - Each fixture has `responses/<name>.json` (captured model output) and `expected/<name>.json` (hand-written ground truth).
- **Offline unit tests (Vitest, `npm test`, run in CI):** focus on integration boundaries and isolation, not on re-testing Invoify:
  - Layer 2 — number formats and ambiguity, relative dates against an anchor, currency allow-list, per-field/per-item salvage.
  - Layer 3 — pure mapping into form paths and item rows.
  - Layer 4 / guardrails — flag off (UI renders nothing; server `404` before any model call), over-length text (`413`, no model call), exactly one retry on validation failure, raw text never reaches logs.
- **Live mini-eval (`npm run eval:ai`, manual, not in CI):** 5 fixtures × 3 runs; reports schema pass rate (1st attempt / after retry), field & line-item accuracy, **hallucination rate** (filled where the expected value is `null`), ambiguity/missing recall, salvage rate, latency p50/p95 (of 15 calls), and cost per run from token usage.
- **Reproducible diff metric:** `features/ai-autofill/scripts/diffstat.sh` reports `git diff --stat baseline-upstream...HEAD` for the feature vs. existing Invoify files.

## 5-Day Schedule

- **Day 1:** Fork verification (`npm run build`), baseline tag, `PLAN.md` decisions, Vitest setup, feature flags, `resolveCallerContext()`, no-raw-text-logging rule, rate/daily cap, input cap, and the `POST /api/ai-autofill` stub.
- **Day 2:** Normalizers (numbers, dates, currency) and `schema.ts` with per-field/per-item `safeParse`; AI SDK extraction with timeout budget and single Zod retry; offline Vitest tests.
- **Day 3:** Pure `mapper.ts`, `applyToForm.ts` (replace/append choice), `data-field` attributes, highlight + summary list, `"Processing..."` state, privacy notice, `"Not found"` / ambiguous indicators.
- **Day 4:** Fixtures with captured responses and ground truth, live mini-eval, diff metric, feature README + root README section, end-to-end checks on all 5 fixtures (plus flag off), 45–60 s Before/After demo video.
- **Day 5 (Buffer):** Polish edge cases found during testing, refine demo video/Upwork case copy, or prepare a clean PR if the repository/scope warrants it.

## Decision log

| Date       | Decision                                                                                                  | Reason                                                                                                                                | Rejected alternative                                                               |
| ---------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 2026-12-12 | Line items written via `setValue("details.items", …)`                                                     | The wizard unmounts inactive steps and `useFieldArray` lives in `Items.tsx`; a second instance would get out of sync                  | Second `useFieldArray` (`replace` / `append`) in the panel                         |
| 2026-12-12 | Highlight = one `<style>` with `[name]` / `[data-field]` selectors                                        | Inputs already expose `name`; zero edits to input components                                                                          | Per-component `useAiSuggested()` hook (couples Invoify components to feature code) |
| 2026-12-12 | `data-field={name}` on date picker and currency select triggers                                           | These controls have no `name` in the DOM; a generic attribute keeps the dependency one-way                                            | Panel-only summary list (no in-place highlight for those fields)                   |
| 2026-12-12 | Server currency allow-list = `Intl.supportedValuesOf("currency")` (superseded 2026-12-13)                 | Invoify fetches currencies in the browser; no server-side list exists                                                                 | Hard-coded copy of the openexchangerates list                                      |
| 2026-12-12 | Permissive wire schema, numbers as raw strings                                                            | AI SDK validates whole objects; per-field salvage and deterministic number parsing need raw values                                    | Strict Zod schema passed directly to `Output.object`                               |
| 2026-12-12 | Relative due date: model returns N days, code computes `(issueDate ?? today) + N`                         | Invoify has only concrete dates; date math must be deterministic and testable                                                         | Explicit dates only (`dueDate` → "Not found" for typical "Net 30" emails)          |
| 2026-12-12 | Charges: set `amountType` before `amount`                                                                 | `ChargesContext` syncs switches/types in an effect keyed on the amount                                                                | Editing `ChargesContext`                                                           |
| 2026-12-12 | Vercel AI SDK + `@ai-sdk/anthropic`, default `claude-haiku-5-5`                                           | Structured output, token usage for cost metrics, provider swappable                                                                   | Plain `fetch`, OpenAI SDK                                                          |
| 2026-12-12 | Vitest + `@faker-js/faker`, unit tests in CI; live eval manual only                                       | Offline, fast, no API keys in CI; eval costs tokens                                                                                   | Running the live eval on every commit                                              |
| 2026-12-12 | Vitest config lives in `features/ai-autofill/vitest.config.mts`; `npm test` points to it                  | No new config files in the Invoify root                                                                                               | Root `vitest.config.ts`                                                            |
| 2026-12-12 | `vitest@^4.1`                                                                                             | `vitest@5` requires `@types/node` ^22 / ≥24; CI runs Node 20                                                                          | `vitest@5` + Node 22 typings                                                       |
| 2026-12-12 | `@types/node` 20.6.2 → 20.19.43 (exact pin kept)                                                          | Vite 7/8 (via Vitest) declares `@types/node` ^20.19; type definitions only, same Node 20 major                                        | `--legacy-peer-deps`; Vitest 2.x                                                   |
| 2026-12-12 | `lint` script lists `--dir app --dir components --dir lib --dir features`                                 | `next lint` only covers `app, pages, components, lib, src` by default, so `features/` would go unlinted (`pages`, `src` do not exist) | `eslint.dirs` in `next.config.js`                                                  |
| 2026-12-12 | Daily cap consumed after input validation, not before                                                     | Spend limit: empty or oversized input must not use up the day's model calls; the per-IP limit still runs before the body is read      | Daily cap checked right after the rate limit                                       |
| 2026-12-12 | Own input reader `server/input.ts`                                                                        | `parseJsonBody` answers "Invalid invoice data" and caps at 4 MB; this endpoint needs its own cap and messages                         | Reusing `parseJsonBody`                                                            |
| 2026-12-12 | Body streamed and capped at 12 bytes per character + 1 KB                                                 | A chunked body without `Content-Length` is never buffered whole; a `\u`-escaped surrogate pair is 12 bytes                            | `req.text()`, then a size check                                                    |
| 2026-12-12 | Temporary `stubExtractor` behind the route until the model call lands                                     | Lets the endpoint, limits and kill switch ship and be tested without a provider                                                       | Shipping the route together with the model call                                    |
| 2026-12-12 | Stub reports every field in `missingFields`                                                               | The panel can be built against a realistic "nothing found" answer                                                                     | Empty lists                                                                        |
| 2026-12-12 | Field lists use Invoify form paths (`AUTOFILL_FIELDS` in `fields.ts`)                                     | The panel highlights by `name` / `data-field` with no translation step                                                                | Extraction schema keys                                                             |
| 2026-12-12 | Hard time budget: `Promise.race` against the abort, not only the signal                                   | `504` on time even if an extractor ignores `signal`                                                                                   | Trusting the extractor to honour the signal                                        |
| 2026-12-12 | Client abort (`req.signal`) wired in slice 5; `requestSignal` seam now                                    | `client_aborted` vs `timeout` only matters once a real model call takes the signal                                                    | `AbortSignal.any` before there is a model call                                     |
| 2026-12-12 | Due date from relative terms computed in the client mapper                                                | The browser knows the user's calendar day; the server needs no `today` and no client date to validate                                 | Server UTC date (a day off on US afternoons); validated `clientDate`               |
| 2026-12-12 | Every answer but the kill switch is logged: outcome, status, length                                       | Shows limits and failures; no text, IP or IP hash in logs                                                                             | Hashed caller bucket (HMAC of the IP)                                              |
| 2026-12-12 | AI SDK 7 (`ai@^7.1`, `@ai-sdk/anthropic@^4`); CI on Node 22, `@types/node` 22.20.8                        | `ai@7` requires Node ≥ 22; Vercel no longer deploys new builds on Node 20; zod 3.25.76 already satisfies its peer range               | AI SDK 6 on Node 20                                                                |
| 2026-12-12 | `generateText` + `Output.object`, not `experimental_extract`                                              | The extraction API may change in patch releases and parses numbers itself; ambiguity rules need raw strings                           | `experimental_extract`                                                             |
| 2026-12-12 | Fields checked with Invoify's `InvoiceSchema` / `ItemSchema` validators                                   | An applied value always passes the form (name ≤ 50, email ≤ 30, price > 0)                                                            | Separate rules in the feature                                                      |
| 2026-12-12 | An item is returned only when complete; a missing quantity means 1                                        | Invoify rejects an item without a valid quantity or price; most emails omit "1 ×"                                                     | Partial items with `null` numbers                                                  |
| 2026-12-12 | Decimal hint only from unambiguous numbers, not from currency placement                                   | Placement (`1.200 €`) is a weak signal; a wrong fill is worse than an `ambiguous` field                                               | Currency-symbol placement as a hint                                                |
| 2026-12-12 | Formatting checked only on new/changed files                                                              | Upstream already fails `prettier --check` on 85 files; reformatting would inflate the Invoify diff                                    | Running `npm run format` on the whole repo                                         |
| 2026-12-13 | A rejected item's parts are reported as `items[i].<part>`, not `details.items[i].<part>`                  | The item never reaches the form, so a form path would make the panel highlight an unrelated row                                       | Form paths plus a rule that the panel must not highlight them                      |
| 2026-12-13 | A negative discount is read as its absolute value; a negative tax or shipping cost is invalid             | Invoices often write a discount as `-€50`; a negative tax or shipping cost is a misread                                               | Rejecting every negative charge                                                    |
| 2026-12-13 | A charge is a percentage when it has `%` or the word `percent` / `per cent`; the prompt asks to keep them | Otherwise `10 percent` would silently become an amount of 10                                                                          | Only the `%` sign                                                                  |
| 2026-12-13 | Currency allow-list = keys of `currencies.json` + `SLE`, `XCG`, `ZWG`                                     | Matches the dropdown exactly (173 codes) and does not depend on Node's ICU; `Intl` rejected `BTC` and accepted `XSU`                  | `Intl.supportedValuesOf("currency")`; fetching openexchangerates on the server     |
| 2026-12-13 | A due date before the issue date is `ambiguous`                                                           | Most likely the model swapped the dates; a wrong fill is worse than an `ambiguous` field                                              | Accepting it                                                                       |
| 2026-12-13 | An amount string must hold exactly one number; an amount in parentheses is `invalid`                      | Stripping words used to glue numbers (`2 x 100` → 2100) and drop signs (`(15.00)` → 15)                                               | Reading parentheses as a minus; joining all digits                                 |
| 2026-12-13 | Number tests run over every Invoify UI locale plus `de-CH` and `en-IN`                                    | The pasted text's number format, not the UI language, decides parsing; these two add apostrophe and lakh grouping                     | Only the UI locales                                                                |
