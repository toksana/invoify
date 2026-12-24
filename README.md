# AI Invoice Autofill for Invoify

> **This is a fork of [al1abb/invoify](https://github.com/al1abb/invoify) (MIT).** Invoify is the work of its original author. My addition is the AI Autofill module described here. Not affiliated with the original project.

Paste a client's email, review the extracted values, and apply them to the existing invoice form.

![AI Autofill demo](features/ai-autofill/demo.gif)

- **Isolated:** 7 existing files changed (+46 / −8, not counting docs and the lockfile), the feature lives in its own module
- **Safe by default:** behind a feature flag, nothing is written until the user clicks Apply
- **Handles bad output:** per-field validation, one retry, unclear values flagged instead of guessed
- **Tested:** offline unit tests, e2e, and a live eval at about $0.0007 per run

**[How it works, limits and eval results →](features/ai-autofill/README.md)** · [Decision log](PLAN.md#decision-log)

---

_Original Invoify README below._

[![Discord](https://img.shields.io/badge/Discord-%40Invoify-000000?style=flat&logo=Discord&logoColor=#5865F2)](https://discord.gg/uhXKHbVKHZ)
[![CI](https://github.com/toksana/invoify/actions/workflows/ci.yml/badge.svg)](https://github.com/toksana/invoify/actions/workflows/ci.yml)
# Invoify

Invoify is a free, web-based invoice generator built with Next.js, TypeScript, React and the shadcn/ui library. Fill in a form, pick a template, and get a real PDF. No account, no subscription, and nothing about your customers stored on a server.

![Invoify Website image](https://github.com/user-attachments/assets/7b7076db-736e-4a82-b61b-cec3c0ff5695)

## Table of Contents

- [Invoify](#invoify)
  - [Table of Contents](#table-of-contents)
  - [Features](#features)
  - [Your data stays in your browser](#your-data-stays-in-your-browser)
  - [AI Autofill (optional)](#ai-autofill-optional)
  - [Languages](#languages)
  - [Technologies](#technologies)
    - [Core Technologies](#core-technologies)
    - [Additional Dependencies](#additional-dependencies)
  - [Demo](#demo)
  - [Getting Started](#getting-started)
    - [Prerequisites](#prerequisites)
    - [Installation](#installation)
    - [Environment variables](#environment-variables)
  - [Development](#development)
    - [Scripts](#scripts)
    - [Tests](#tests)
  - [License](#license)
  - [Discord](#discord)

## Features

- **13 invoice templates:** Classic, Modern, Sidebar, Bold Header, Minimal, Letterhead, Compact, Two-Tone, Bordered, Left Rail, Statement, Corner and Column.
- **Live preview:** edit the form and watch the invoice update as you type.
- **Real PDFs:** rendered with headless Chromium, not a screenshot of the page.
- **Email delivery:** send the finished PDF straight to your client.
- **Save and reload:** keep invoices in your browser and load them back later.
- **Address book:** save senders and clients once, reuse them on every invoice.
- **Export:** download the invoice data as JSON, CSV or XML.
- **Signatures, logos and custom line items,** including per-invoice tax, discount and shipping.
- **18 languages,** for both the interface and the generated PDF.
- **Responsive:** works on a phone as well as a desktop.

A walkthrough of what each part does lives on the [guide page](https://invoify.vercel.app/en/guide).

## Your data stays in your browser

Invoify has no accounts and no database. Everything you enter (the address book, the autosave draft and your saved invoices) is stored locally, and it is encrypted at rest with AES-GCM 256 under a key the browser generates as non-extractable, so the key cannot be copied out of the origin.

Two things worth being clear about:

- This protects you against someone **reading the browser profile off disk**: a shared or stolen machine, a filesystem backup, a synced profile, another OS account.
- It does **not** protect against a script injected into the page, which holds the same key handle the app does. Defending against that would need a passphrase the app never stores.

The only time invoice data leaves your machine is when you generate a PDF or send one by email, and it is not retained afterwards.

If [AI Autofill](#ai-autofill-optional) is switched on, the text you paste into it also leaves your machine: it is sent to Anthropic. It is off by default.

## AI Autofill (optional)

Paste a client's email or message, and the form gets draft values for the parties, dates, line items, tax and discount. You see a preview first, nothing is written until you apply it, and values the text leaves unclear are listed for you to check instead of being guessed.

The feature is off by default. To turn it on, set these in `.env.local` and restart (or rebuild) the app:

```bash
AI_AUTOFILL_ENABLED=true
NEXT_PUBLIC_AI_AUTOFILL_ENABLED=true
ANTHROPIC_API_KEY=your-key
```

How it works, its limits and its eval results are in [`features/ai-autofill/README.md`](features/ai-autofill/README.md).

## Languages

Arabic, Azerbaijani, Catalan, Chinese (Simplified), English, French, German, Hebrew, Indonesian, Italian, Japanese, Norwegian (Bokmål), Norwegian (Nynorsk), Polish, Portuguese (Brazil), Serbian, Spanish and Turkish.

Right-to-left layouts are supported for Arabic and Hebrew. Some PDF translations are still incomplete and fall back to English.

## Technologies

### Core Technologies

- **Next.js 15:** React framework for SSR and client-side navigation.
- **TypeScript:** JavaScript superset with static typing.
- **Shadcn-UI:** UI library for enhanced visuals.
- **Tailwind:** Utility-first CSS framework.
- **React Hook Form:** Form management for React.
- **Zod:** TypeScript-first schema validation.
- **Puppeteer:** PDF generation with headless browsers.
- **next-intl:** Internationalized routing and messages.

### Additional Dependencies

- **Nodemailer:** Node.js module for sending emails.
- **Lucide Icons:** Collection of customizable SVG icons.
- **Playwright:** End-to-end tests.

## Demo

> [!NOTE]
> [Issue #11](https://github.com/al1abb/invoify/issues/11) reports PDF generation problems in Mozilla Firefox and is still open. The automated tests run against Chromium only, so the current state in Firefox is untested.

The [live demo](https://invoify.vercel.app) is the original Invoify, without AI Autofill. To try AI Autofill, run this fork locally: see [AI Autofill](#ai-autofill-optional).

## Getting Started

Follow these instructions to get Invoify up and running on your local machine.

### Prerequisites

- Node.js 22 or later, and npm.

### Installation

1. Clone the repository:

   ```bash
   git clone https://github.com/toksana/invoify.git
   cd invoify
   ```
2. Install dependencies

   ```bash
   npm install
   ```
3. Create an `.env.local` file, for example with `cp .env.example .env.local`. See [Environment variables](#environment-variables) below. You can skip this if you need neither the "send PDF by email" feature nor AI Autofill.
4. Start development server

   ```bash
   npm run dev
   ```
5. Open your web browser and access the application at [http://localhost:3000](http://localhost:3000)

### Environment variables

All of these are optional; the app runs without them, minus the features they enable.

| Variable | Required for | Notes |
| --- | --- | --- |
| `NODEMAILER_EMAIL` | Sending invoices by email | The Gmail address that sends the mail. |
| `NODEMAILER_PW` | Sending invoices by email | A [Gmail **App Password**](https://support.google.com/accounts/answer/185833), **not** your account password. Requires 2-Step Verification. |
| `AI_AUTOFILL_ENABLED` | AI Autofill | `true` turns on the endpoint. Anything else is off. |
| `NEXT_PUBLIC_AI_AUTOFILL_ENABLED` | AI Autofill | `true` shows the panel. Read at build time. |
| `ANTHROPIC_API_KEY` | AI Autofill | An Anthropic API key. Server only. |
| `AI_AUTOFILL_MODEL` | Nothing, optional | Model for AI Autofill. Default: `claude-haiku-5-5`. |

## Development

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Development server. |
| `npm run build` | Production build. |
| `npm run start` | Serve the production build. |
| `npm run lint` | ESLint. |
| `npm run format` | Prettier, writing in place. |
| `npm test` | Unit tests (Vitest) for AI Autofill. |
| `npm run eval:ai` | Live eval of AI Autofill. Calls the model, so it needs a key and costs money (well under a cent per text). |
| `npm run test:e2e` | Playwright end-to-end tests. |
| `npm run test:e2e:ui` | The same tests in Playwright's UI mode. |
| `npm run analyze` | Production build with the bundle analyzer. |
| `npx tsc --noEmit` | Typecheck. |

`predev` and `prebuild` run `scripts/build-pdf-css.mjs`, which compiles the stylesheet the PDF renderer inlines. It runs automatically, so you only need `npm run build:pdf-css` if you change PDF styling and want to rebuild it on its own.

### Tests

```bash
npm test

npx playwright install --with-deps chromium
npm run test:e2e
```

The end-to-end suite builds and serves the production bundle, then runs against it in a desktop and a mobile viewport. CI runs the same typecheck, lint and test steps on every push and pull request. See [`.github/workflows/ci.yml`](.github/workflows/ci.yml).

## License

Distributed under the MIT License. See [`LICENSE`](LICENSE) for more information.

## Discord
Join the Discord server [here](https://discord.gg/uhXKHbVKHZ)
