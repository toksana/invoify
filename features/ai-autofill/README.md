# AI Autofill

Paste a client's email or message and get draft values in the invoice form: sender, client, dates, currency, line items, discount, tax and shipping.

![Demo: a client's email is extracted, reviewed and applied to the invoice form, and the total is calculated](demo.gif)

It is an optional, isolated addition to Invoify. With the flags off there is no panel and the endpoint answers `404`. It never submits the form, generates a PDF or saves an invoice.

- [Turn it on](#turn-it-on)
- [What the user sees](#what-the-user-sees)
- [How it works](#how-it-works)
- [What it changes in Invoify](#what-it-changes-in-invoify)
- [Privacy](#privacy)
- [Limits and production notes](#limits-and-production-notes)
- [Eval](#eval)
- [Tests](#tests)
- [Known limitations](#known-limitations)

## Turn it on

Needs Node.js 22 or later. Put these in `.env.local`:

| Variable                          | Value    | Notes                                                                |
| --------------------------------- | -------- | -------------------------------------------------------------------- |
| `AI_AUTOFILL_ENABLED`             | `true`   | Server flag and kill switch for `POST /api/ai-autofill`.             |
| `NEXT_PUBLIC_AI_AUTOFILL_ENABLED` | `true`   | Shows the panel. Inlined by `next build`, so rebuild after a change. |
| `ANTHROPIC_API_KEY`               | your key | Server only.                                                         |
| `AI_AUTOFILL_MODEL`               | optional | Default: `claude-haiku-5-5`.                                         |

Only `true` turns a flag on. To stop the feature in production, turn off `AI_AUTOFILL_ENABLED`: the server flag alone blocks every model call.

## What the user sees

1. Paste text and press **Extract fields**.
2. A preview lists the values found. Where Apply would overwrite something, it shows the old value.
3. Fields the text does not state are listed as not found. Unclear values (`7% or 19%`, `1.200` with no other number to settle it) are left empty and listed for review.
4. If the invoice already has line items, the user chooses to replace them or add to them.
5. **Apply to form** writes the values and highlights them in the form. Editing a field removes its highlight.

## How it works

The model only reads and copies. Code does the parsing, checks and arithmetic, so those parts are predictable and covered by offline tests.

```text
pasted text
  -> client/requestAutofill.ts   POST /api/ai-autofill
  -> server/handler.ts           flag, rate limit, size limits, daily cap, timeout
  -> server/extract.ts           model call, at most one retry
  -> schema.ts, normalize/       numbers, dates, currency, checks per field
  -> mapper.ts                   answer to form paths, due date, line totals
  -> preview (ui/)               the user reviews and applies
  -> applyToForm.ts              setValue on the existing form
```

- **Numbers stay as written until our code reads them.** The model returns `"1.200,50 €"` as text. A number that could mean two things is reported, not guessed.
- **The model never calculates dates.** "Net 30" comes back as 30 days, and the browser adds them to the invoice date.
- **Each field is checked on its own** with Invoify's own validators. One bad value does not lose the others.
- **One retry at most,** and only for values that failed a check or an answer that did not match the schema. Missing and unclear values are correct answers and are not retried.
- **Pasted text cannot trigger actions.** The model has no tools, and its answer can only become draft values that the user reviews.

The reasons behind these choices are in the decision log in [`PLAN.md`](../../PLAN.md#decision-log).

## What it changes in Invoify

The feature lives in `features/ai-autofill/` and `app/api/ai-autofill/route.ts`. It reaches the form through the form context that Invoify already provides. Outside the docs and the lockfile, seven existing files change, by 46 added and 8 removed lines:

| File                                                           | Change                                                           |
| -------------------------------------------------------------- | ---------------------------------------------------------------- |
| `app/components/invoice/InvoiceForm.tsx`                       | Mounts the panel.                                                |
| `app/components/reusables/form-fields/CurrencySelector.tsx`    | A `data-field` attribute, so the highlight can find the control. |
| `app/components/reusables/form-fields/DatePickerFormField.tsx` | The same attribute.                                              |
| `tailwind.config.js`                                           | Scans `features/` for classes.                                   |
| `package.json`                                                 | Dependencies, `test` and `eval:ai` scripts, lint paths.          |
| `playwright.config.ts`                                         | Builds the tests with the panel on and the endpoint off.         |
| `.github/workflows/ci.yml`                                     | Runs the unit tests; Node.js 22.                                 |

The feature itself is about 4,100 lines of code, plus about 9,500 lines of tests, fixtures and eval. For the current numbers, run:

```bash
features/ai-autofill/scripts/diffstat.sh
```

It compares with the `baseline-upstream` tag. In a clone without that tag, pass the commit: `diffstat.sh 3859b3c`.

## Privacy

- The pasted text is sent to Anthropic. The panel says so next to the input.
- The app does not store the text or the answer on the server.
- Logs hold only the outcome, HTTP status, text length, duration and error name. They never hold the text, extracted values or the caller's IP address.

What Anthropic does with API data is set by its terms and your agreement with it.

## Limits and production notes

| Limit                              | Value                                               |
| ---------------------------------- | --------------------------------------------------- |
| Text length                        | 12,000 characters                                   |
| Requests per IP address            | 10 per minute                                       |
| Model calls per day (UTC)          | 300, retries included                               |
| Time for the model, retry included | 25 s on the server; the browser gives up after 35 s |

The rate limit and the daily cap are counted in memory. Each server instance has its own counters, and a restart clears them, so on serverless hosting the real ceiling is higher. The IP address comes from a request header that a caller can fake if no trusted proxy sets it. Before a public launch:

- Set a spend limit on the Anthropic key. It is the only hard limit on cost.
- Move both counters to a shared store such as Redis.
- Add a rate-limit rule for `/api/ai-autofill` in your firewall.
- For accounts or tenants, extend `resolveCallerContext()` in `server/callerContext.ts`. It is the one place that identifies the caller.

## Eval

`npm run eval:ai` sends five sample texts through the production prompt, model and parser, three times each, and compares the answers with results written by hand. It needs `ANTHROPIC_API_KEY`, is not part of CI, and overwrites [`eval/report.json`](eval/report.json).

`claude-haiku-5-5`, 2026-12-24, 15 runs:

| Metric                                           | Result           |
| ------------------------------------------------ | ---------------- |
| Schema match, first attempt                      | 100.0% (15/15)   |
| Runs that needed the retry                       | 0.0% (0/15)      |
| Field accuracy                                   | 100.0% (330/330) |
| Line-item accuracy                               | 100.0% (27/27)   |
| Line items not in the text                       | 0                |
| Hallucination rate (filled, but should be empty) | 0.0% (0/174)     |
| Missing fields reported                          | 100.0% (168/168) |
| Unclear values left for review                   | 100.0% (12/12)   |
| Latency p50 / p95                                | 2.3 s / 2.9 s    |
| Cost per run                                     | $0.00066         |

**Read these numbers as a regression check, not as real-world accuracy.** The five texts are invented, under 600 characters each, and the prompt was improved against them. Earlier runs the same day found real problems:

| Run | Fields correct | Wrongly filled | What it showed                                                                                                                                  |
| --- | -------------- | -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 327/330        | 3/174          | The person who signed the email was filled in as the invoice sender. Fixed in the prompt.                                                       |
| 2   | 329/330        | 0/174          | One payment term included its label. Conflicting tax rates were left empty but reported as "not found". The parser now reports them as unclear. |
| 3   | 330/330        | 0/174          | The table above.                                                                                                                                |

In run 1 the model also stopped after a few fields in 2 of 15 runs. The retry recovered both.

## Tests

```bash
npm test                                      # unit tests, offline
npm run test:e2e -- e2e/ai-autofill.spec.ts   # the panel in a browser, endpoint mocked
npm run eval:ai                               # live model, needs a key
```

The unit tests include real model answers saved in `fixtures/responses/`, so parser changes are checked against them without a key. To save new ones, run `AI_AUTOFILL_EVAL_RECORD=true npm run eval:ai`.

## Known limitations

- The panel is in English only. In a full integration it would use Invoify's `next-intl` translations.
- Text only: no PDF, image or attachment input.
- Accuracy on long threads and on languages other than English has not been measured.
- Conflicting values are flagged for the invoice number, dates, currency, payment terms, discount, tax and shipping, not for names, addresses or line items.
- A bare `$` does not set the currency, because it can mean several.
- After a line item is deleted, a highlight can move to the next row if that row holds the same value.
