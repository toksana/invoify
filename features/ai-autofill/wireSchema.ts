import { z } from "zod";

const text = (description: string) =>
    z.string().nullable().describe(`${description} Null if not stated.`);

const rawAmount = (description: string) =>
    z
        .string()
        .nullable()
        .describe(
            `${description} Copy it exactly as written, with its symbols and separators (e.g. "1.200,50 €", "$1,200.50", "10%"); a percentage keeps its % sign or the word "percent". Never convert or calculate. Null if not stated.`
        );

const party = (role: string) =>
    z
        .object({
            name: text(`${role} name (person or company).`),
            email: text(`${role} email address.`),
            phone: text(`${role} phone number.`),
            address: text(`${role} street address.`),
            city: text(`${role} city.`),
            zipCode: text(`${role} postal code.`),
            country: text(`${role} country.`),
        })
        .describe(`The ${role.toLowerCase()} of the invoice.`);

const item = z.object({
    name: text("Short name of the product or service."),
    description: text("Extra details about the item."),
    quantity: rawAmount("Quantity."),
    unitPrice: rawAmount("Price of one unit."),
});

/** The answer's fields the model can report under `conflicting`. */
export const CONFLICT_KEYS = [
    "invoiceNumber",
    "issueDate",
    "dueDate",
    "currency",
    "paymentTerms",
    "discount",
    "tax",
    "shipping",
] as const;

export type ConflictKey = (typeof CONFLICT_KEYS)[number];

/**
 * What the model fills. Deliberately permissive: every leaf is nullable and
 * numbers are raw strings exactly as written, because the AI SDK validates
 * whole objects while strict rules (per-field salvage, number formats,
 * calendar dates, whole-day terms, currency codes) live in `schema.ts`.
 */
export const wireSchema = z.object({
    sender: party("Sender (who issues the invoice and gets paid)"),
    receiver: party("Receiver (who is billed)"),
    invoiceNumber: text("Invoice number or reference."),
    issueDate: text("Invoice date as YYYY-MM-DD; only if stated with a year."),
    dueDate: z
        .object({
            iso: text(
                "Explicit due date as YYYY-MM-DD; only if stated with a year."
            ),
            relativeDays: z
                .number()
                .nullable()
                .describe(
                    'Payment term as a whole number of days if stated relatively ("Net 30" → 30, "in two weeks" → 14). Do not compute a date. Null if not stated.'
                ),
            phrase: text(
                'The payment term phrase exactly as written, e.g. "Net 30".'
            ),
        })
        .describe("When payment is due."),
    currency: text(
        "ISO 4217 code (EUR, USD). Only if the code or an unambiguous symbol (€, £) is used; null for a bare $."
    ),
    paymentTerms: text("Payment terms or instructions, verbatim."),
    discount: rawAmount("Discount as an amount or a percentage."),
    tax: rawAmount("Tax or VAT as an amount or a percentage."),
    shipping: rawAmount("Shipping cost as an amount or a percentage."),
    items: z.array(item).describe("Line items in the order they appear."),
    // Strings, not an enum: one unknown name must not cost the whole answer.
    conflicting: z
        .array(z.string())
        .describe(
            `Names of the fields above for which the text gives two or more different values without settling on one ("either 5% or 8%"). Leave such a field null and list it here. Allowed names: ${CONFLICT_KEYS.join(", ")}. Empty if there are none.`
        ),
});

export type WireExtraction = z.infer<typeof wireSchema>;
export type WireItem = WireExtraction["items"][number];
