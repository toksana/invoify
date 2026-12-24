import { faker } from "@faker-js/faker";
import { test, expect, type Locator, type Page } from "@playwright/test";

import type { AutofillResult } from "../features/ai-autofill/types";

/**
 * AI autofill in the real page, with the endpoint mocked in the browser.
 *
 * The unit tests cover the mapper, the apply and the panel's markup; this
 * covers what only a browser shows: that the answer reaches the form's
 * inputs, that the highlight lands on them and leaves on the first edit,
 * that Replace / Append rewrite the item rows, and that none of it submits
 * the invoice. No model is called: playwright.config.ts keeps the endpoint
 * off, so a request that slips past the mock gets a 404, not tokens.
 */

const ENDPOINT = "**/api/ai-autofill";

/** Every route that submits, sends or exports an invoice. */
const INVOICE_SUBMISSION = /\/api\/invoice\/(generate|send|export)(\?|$)/;

/** Wizard step indexes, as in Invoify's step nav. */
const STEP = { parties: 0, items: 2, summary: 4 } as const;

/** Same allowance as the smoke suite: the analytics script 404s off Vercel. */
const EXPECTED_FAILING_REQUESTS = [/\/_vercel\/insights\//];

interface MockAnswer {
    result: AutofillResult;
    senderName: string;
    senderEmail: string;
    receiverName: string;
    itemNames: [string, string];
}

/** A distinct product name, so a row can be told apart from the others. */
const productName = (taken: readonly string[]): string => {
    const name = `${faker.commerce.productName()} ${faker.string.alphanumeric(4)}`;
    return taken.includes(name) ? productName(taken) : name;
};

/**
 * An answer with values on two steps, two line items, one field not found
 * and one ambiguous: everything the preview has a place for.
 */
const mockAnswer = (): MockAnswer => {
    const senderName = faker.company.name();
    // Short on purpose: the server validates against Invoify's schema, which
    // caps an email at 30 characters, and so a real answer never holds a
    // longer one. faker.internet.email() often does.
    const senderEmail = `${faker.string.alpha(8).toLowerCase()}@example.com`;
    const receiverName = faker.person.fullName();
    const first = productName([]);
    const itemNames: [string, string] = [first, productName([first])];
    return {
        senderName,
        senderEmail,
        receiverName,
        itemNames,
        result: {
            values: {
                "sender.name": senderName,
                "sender.email": senderEmail,
                "receiver.name": receiverName,
                "details.invoiceNumber": `INV-${faker.string.numeric(4)}`,
            },
            items: itemNames.map((name) => ({
                name,
                description: "",
                quantity: faker.number.int({ min: 1, max: 9 }),
                unitPrice: faker.number.int({ min: 10, max: 900 }),
            })),
            missingFields: ["details.dueDate"],
            ambiguousFields: [
                {
                    path: "details.taxDetails.amount",
                    reason: "Two tax rates are mentioned",
                },
            ],
            invalidFields: [],
        },
    };
};

/** Answers the endpoint with `result` and keeps every text it was sent. */
const mockEndpoint = async (
    page: Page,
    result: AutofillResult
): Promise<string[]> => {
    const sentTexts: string[] = [];
    await page.route(ENDPOINT, async (route) => {
        const body: unknown = route.request().postDataJSON();
        const text =
            typeof body === "object" && body !== null && "text" in body
                ? String(body.text)
                : "";
        sentTexts.push(text);
        await route.fulfill({ json: result });
    });
    return sentTexts;
};

/**
 * Counts every way the invoice could be submitted: requests to the invoice
 * routes and `submit` events on any form. The listener is installed before
 * the page's own scripts, and in the capture phase, so a handler that calls
 * `preventDefault` still gets counted.
 */
const trackSubmissions = async (page: Page): Promise<() => Promise<number>> => {
    const requests: string[] = [];
    page.on("request", (req) => {
        if (INVOICE_SUBMISSION.test(req.url())) requests.push(req.url());
    });
    await page.addInitScript(() => {
        const counter = window as unknown as { __submitEvents: number };
        counter.__submitEvents = 0;
        document.addEventListener(
            "submit",
            () => {
                counter.__submitEvents += 1;
            },
            true
        );
    });
    return async () => {
        const events = await page.evaluate(
            () =>
                (window as unknown as { __submitEvents: number }).__submitEvents
        );
        return requests.length + events;
    };
};

/** Console errors, page errors and failed requests, as in smoke.spec.ts. */
const collectProblems = (page: Page): string[] => {
    const problems: string[] = [];
    page.on("console", (msg) => {
        if (msg.type() !== "error") return;
        if (msg.text().includes("Failed to load resource")) return;
        problems.push(`console: ${msg.text()}`);
    });
    page.on("pageerror", (err) => problems.push(`pageerror: ${err.message}`));
    page.on("response", (res) => {
        if (res.status() < 400) return;
        const url = res.url();
        if (EXPECTED_FAILING_REQUESTS.some((re) => re.test(url))) return;
        // The warm ping's per-IP limit trips over a full suite run.
        if (
            res.status() === 429 &&
            new URL(url).pathname === "/api/invoice/warm"
        ) {
            return;
        }
        problems.push(`http ${res.status()}: ${url}`);
    });
    return problems;
};

/**
 * Opens the form with CSS transitions off. Invoify's inputs fade their
 * background (`transition-colors`), so a color read right after Apply or an
 * edit would catch the fade halfway.
 */
const openApp = async (page: Page): Promise<void> => {
    await page.goto("/en");
    await page.addStyleTag({
        content: "*, *::before, *::after { transition: none !important; }",
    });
};

const stepButton = (page: Page, step: number): Locator =>
    page.locator("nav[aria-label] ol button").nth(step);

const field = (page: Page, name: string): Locator =>
    page.locator(`[name="${name}"]`);

const itemName = (page: Page, index: number): Locator =>
    field(page, `details.items[${index}].name`);

const panelToggle = (page: Page): Locator =>
    page.getByRole("button", { name: /Autofill from text/ });

const panel = (page: Page): Locator => page.locator("#ai-autofill-panel");

/** Opens the panel, pastes a text and waits for the preview. */
const extract = async (page: Page, text: string): Promise<void> => {
    await panelToggle(page).click();
    await page.getByLabel("Client email or message").fill(text);
    await page.getByRole("button", { name: "Extract fields" }).click();
    await expect(panel(page).getByText("Will be filled")).toBeVisible();
};

/** Makes the form's first item row a real one, so Replace / Append is asked. */
const typeExistingRow = async (page: Page, name: string): Promise<void> => {
    await stepButton(page, STEP.items).click();
    await itemName(page, 0).fill(name);
    await stepButton(page, STEP.parties).click();
};

const backgroundOf = (locator: Locator): Promise<string> =>
    locator.evaluate((el) => getComputedStyle(el).backgroundColor);

const itemRowNames = async (page: Page): Promise<string[]> =>
    page
        .locator('[name^="details.items["][name$="].name"]')
        .evaluateAll((inputs) =>
            inputs.map((input) => (input as HTMLInputElement).value)
        );

/** One line item at a round price, so the expected totals are exact. */
const ITEM_PRICE = 200;

/**
 * An answer with one item and the given charges, nothing else: the totals
 * then depend only on the charges and their types.
 */
const chargesAnswer = (values: AutofillResult["values"]): AutofillResult => ({
    values,
    items: [
        {
            name: productName([]),
            description: "",
            quantity: 1,
            unitPrice: ITEM_PRICE,
        },
    ],
    missingFields: [],
    ambiguousFields: [],
    invalidFields: [],
});

/** The summary step's "Total Amount" row, which shows the computed total. */
const totalRow = (page: Page): Locator =>
    page
        .locator("div")
        .filter({ has: page.getByText("Total Amount", { exact: true }) })
        .last();

const applyButton = (page: Page): Locator =>
    panel(page).getByRole("button", { name: "Apply to form" });

test.describe("AI autofill", () => {
    test("previews, applies and highlights, and an edit clears the mark", async ({
        page,
    }) => {
        // Arrange
        const problems = collectProblems(page);
        const submissions = await trackSubmissions(page);
        const answer = mockAnswer();
        const sentTexts = await mockEndpoint(page, answer.result);
        const pasted = faker.lorem.paragraph();
        const edited = faker.company.name();
        await openApp(page);

        // Act: preview
        await extract(page, pasted);

        // Assert: the preview names what will be filled and what will not
        expect(sentTexts).toEqual([pasted]);
        const preview = panel(page);
        await expect(
            preview.getByText(answer.senderName, { exact: true })
        ).toBeVisible();
        await expect(preview.getByText(answer.itemNames[0])).toBeVisible();
        await expect(preview.getByText("Not found in text")).toBeVisible();
        await expect(
            preview.getByText("Ambiguous: check manually")
        ).toBeVisible();
        await expect(
            preview.getByText("Two tax rates are mentioned")
        ).toBeVisible();
        // No real rows yet, so there is nothing to replace or append to.
        await expect(
            preview.getByRole("button", { name: "Append rows" })
        ).toHaveCount(0);
        await expect(field(page, "sender.name")).toHaveValue("");

        // Act: apply
        await preview.getByRole("button", { name: "Apply to form" }).click();

        // Assert: values in the inputs, marked against an untouched field
        await expect(preview.getByText("Filled by AI")).toBeVisible();
        await expect(field(page, "sender.name")).toHaveValue(answer.senderName);
        await expect(field(page, "sender.email")).toHaveValue(
            answer.senderEmail
        );
        await expect(field(page, "receiver.name")).toHaveValue(
            answer.receiverName
        );
        const plain = await backgroundOf(field(page, "sender.phone"));
        const marked = await backgroundOf(field(page, "sender.name"));
        expect(marked).not.toBe(plain);
        expect(await backgroundOf(field(page, "sender.email"))).toBe(marked);

        // Act: the user edits one filled field
        await field(page, "sender.name").fill(edited);

        // Assert: only that field loses its mark and its "Filled by AI" row
        await expect
            .poll(() => backgroundOf(field(page, "sender.name")))
            .toBe(plain);
        expect(await backgroundOf(field(page, "sender.email"))).toBe(marked);
        await expect(
            preview.getByText(answer.senderName, { exact: true })
        ).toHaveCount(0);
        await expect(
            preview.getByText(answer.senderEmail, { exact: true })
        ).toBeVisible();

        expect(await submissions()).toBe(0);
        expect(problems, `page problems:\n${problems.join("\n")}`).toEqual([]);
    });

    test("says which of the user's values Apply would replace", async ({
        page,
    }) => {
        // Arrange
        const problems = collectProblems(page);
        const answer = mockAnswer();
        await mockEndpoint(page, answer.result);
        const [mine, retyped] = faker.helpers.uniqueArray(
            () => faker.string.alpha(12),
            2
        );
        await openApp(page);
        await field(page, "sender.name").fill(mine);

        // Act
        await extract(page, faker.lorem.paragraph());

        // Assert: the filled field is named, the empty ones are not
        const preview = panel(page);
        await expect(preview.getByText(`Replaces "${mine}"`)).toBeVisible();
        await expect(
            preview.getByText(answer.receiverName, { exact: true })
        ).toBeVisible();
        await expect(preview.getByText('Replaces ""')).toHaveCount(0);

        // Act & Assert: it follows edits made while the preview is open
        await field(page, "sender.name").fill(retyped);
        await expect(preview.getByText(`Replaces "${retyped}"`)).toBeVisible();
        await field(page, "sender.name").fill("");
        await expect(preview.getByText(`Replaces "${retyped}"`)).toHaveCount(0);

        // The preview only reads the form.
        await expect(field(page, "sender.name")).toHaveValue("");
        expect(problems, `page problems:\n${problems.join("\n")}`).toEqual([]);
    });

    test("keyboard focus follows the panel from view to view", async ({
        page,
    }) => {
        // Arrange
        const problems = collectProblems(page);
        await mockEndpoint(page, mockAnswer().result);
        await openApp(page);
        const view = (name: string): Locator =>
            panel(page).getByRole("group", { name, exact: true });

        // Act & Assert: each step uses the keyboard only
        await panelToggle(page).press("Enter");
        await expect(panelToggle(page)).toBeFocused();
        await page
            .getByLabel("Client email or message")
            .fill(faker.lorem.paragraph());
        await page
            .getByRole("button", { name: "Extract fields" })
            .press("Enter");
        await expect(view("Will be filled")).toBeFocused();
        await applyButton(page).press("Enter");
        await expect(view("Filled by AI")).toBeFocused();
        await panel(page)
            .getByRole("button", { name: "Autofill another text" })
            .press("Enter");
        await expect(view("Autofill from text")).toBeFocused();

        expect(problems, `page problems:\n${problems.join("\n")}`).toEqual([]);
    });

    test("an arriving answer never takes focus from a field in use", async ({
        page,
    }) => {
        // Arrange: an answer that waits until the user is typing elsewhere
        const problems = collectProblems(page);
        const { result } = mockAnswer();
        let release = (): void => undefined;
        const released = new Promise<void>((resolve) => {
            release = resolve;
        });
        await page.route(ENDPOINT, async (route) => {
            await released;
            await route.fulfill({ json: result });
        });
        await openApp(page);
        await panelToggle(page).click();
        await page
            .getByLabel("Client email or message")
            .fill(faker.lorem.paragraph());
        await page.getByRole("button", { name: "Extract fields" }).click();

        // Act
        await field(page, "receiver.city").focus();
        release();

        // Assert
        await expect(panel(page).getByText("Will be filled")).toBeVisible();
        await expect(field(page, "receiver.city")).toBeFocused();
        expect(problems, `page problems:\n${problems.join("\n")}`).toEqual([]);
    });

    test("Replace swaps the existing rows for the extracted ones", async ({
        page,
    }) => {
        // Arrange
        const problems = collectProblems(page);
        const submissions = await trackSubmissions(page);
        const answer = mockAnswer();
        await mockEndpoint(page, answer.result);
        const existing = productName(answer.itemNames);
        await openApp(page);
        await typeExistingRow(page, existing);

        // Act
        await extract(page, faker.lorem.paragraph());
        const replace = panel(page).getByRole("button", {
            name: "Replace current rows",
        });
        const apply = panel(page).getByRole("button", {
            name: "Apply to form",
        });
        // Nothing is preselected: Apply waits for the user's choice.
        await expect(replace).toHaveAttribute("aria-pressed", "false");
        await expect(apply).toBeDisabled();
        await replace.click();
        await expect(replace).toHaveAttribute("aria-pressed", "true");
        await apply.click();
        await stepButton(page, STEP.items).click();

        // Assert
        await expect(itemName(page, 0)).toHaveValue(answer.itemNames[0]);
        expect(await itemRowNames(page)).toEqual(answer.itemNames);

        expect(await submissions()).toBe(0);
        expect(problems, `page problems:\n${problems.join("\n")}`).toEqual([]);
    });

    test("Append keeps the existing rows and adds the extracted ones", async ({
        page,
    }) => {
        // Arrange
        const problems = collectProblems(page);
        const submissions = await trackSubmissions(page);
        const answer = mockAnswer();
        await mockEndpoint(page, answer.result);
        const existing = productName(answer.itemNames);
        await openApp(page);
        await typeExistingRow(page, existing);

        // Act
        await extract(page, faker.lorem.paragraph());
        const append = panel(page).getByRole("button", { name: "Append rows" });
        await append.click();
        await expect(append).toHaveAttribute("aria-pressed", "true");
        await panel(page)
            .getByRole("button", { name: "Apply to form" })
            .click();
        await stepButton(page, STEP.items).click();

        // Assert
        await expect(itemName(page, 2)).toHaveValue(answer.itemNames[1]);
        expect(await itemRowNames(page)).toEqual([
            existing,
            ...answer.itemNames,
        ]);

        expect(await submissions()).toBe(0);
        expect(problems, `page problems:\n${problems.join("\n")}`).toEqual([]);
    });

    test("applied charges reach ChargesContext with their types and the total", async ({
        page,
    }) => {
        // Arrange
        const problems = collectProblems(page);
        const submissions = await trackSubmissions(page);
        await mockEndpoint(
            page,
            chargesAnswer({
                "details.discountDetails.amount": {
                    amount: 10,
                    amountType: "percentage",
                },
                "details.taxDetails.amount": {
                    amount: 5,
                    amountType: "amount",
                },
            })
        );
        await openApp(page);

        // Act: applied from the first step, while Charges is not mounted.
        await extract(page, faker.lorem.paragraph());
        await applyButton(page).click();
        await stepButton(page, STEP.summary).click();

        // Assert: 200 − 10% = 180, + 5 = 185.
        await expect(field(page, "details.discountDetails.amount")).toHaveValue(
            "10"
        );
        await expect(field(page, "details.taxDetails.amount")).toHaveValue("5");
        await expect(totalRow(page)).toContainText("185.00");

        expect(await submissions()).toBe(0);
        expect(problems, `page problems:\n${problems.join("\n")}`).toEqual([]);
    });

    test("a charge whose amount stays the same still takes the new type", async ({
        page,
    }) => {
        // Arrange: the user typed a discount of 10 as an amount.
        const problems = collectProblems(page);
        const submissions = await trackSubmissions(page);
        await mockEndpoint(
            page,
            chargesAnswer({
                "details.discountDetails.amount": {
                    amount: 10,
                    amountType: "percentage",
                },
            })
        );
        await openApp(page);
        await stepButton(page, STEP.items).click();
        await itemName(page, 0).fill(productName([]));
        await field(page, "details.items[0].quantity").fill("1");
        await field(page, "details.items[0].unitPrice").fill(
            String(ITEM_PRICE)
        );
        await stepButton(page, STEP.summary).click();
        await page.getByRole("button", { name: "Discount" }).click();
        await field(page, "details.discountDetails.amount").fill("10");
        await expect(totalRow(page)).toContainText("190.00");

        // Act: applied on the summary step, while Charges is mounted.
        await extract(page, faker.lorem.paragraph());
        await panel(page)
            .getByRole("button", { name: "Replace current rows" })
            .click();
        await applyButton(page).click();

        // Assert: 200 − 10% = 180, not 200 − 10 = 190.
        await expect(field(page, "details.discountDetails.amount")).toHaveValue(
            "10"
        );
        await expect(totalRow(page)).toContainText("180.00");

        expect(await submissions()).toBe(0);
        expect(problems, `page problems:\n${problems.join("\n")}`).toEqual([]);
    });

    test("applies the rows while the items step is on screen", async ({
        page,
    }) => {
        // Arrange
        const problems = collectProblems(page);
        const submissions = await trackSubmissions(page);
        const answer = mockAnswer();
        await mockEndpoint(page, answer.result);
        await openApp(page);
        await stepButton(page, STEP.items).click();

        // Act: useFieldArray is mounted and must pick up the new rows.
        await extract(page, faker.lorem.paragraph());
        await applyButton(page).click();

        // Assert
        await expect(itemName(page, 1)).toHaveValue(answer.itemNames[1]);
        expect(await itemRowNames(page)).toEqual(answer.itemNames);

        expect(await submissions()).toBe(0);
        expect(problems, `page problems:\n${problems.join("\n")}`).toEqual([]);
    });
});
