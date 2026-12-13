/**
 * Scalar form fields the autofill can fill, as Invoify form paths.
 *
 * These are the names used in `missingFields`, `ambiguousFields` and
 * `invalidFields`, so the panel can highlight a field by its `name` /
 * `data-field` attribute without translating. Line items are reported
 * separately in `items`.
 */
export const PARTY_FIELDS = [
    "name",
    "email",
    "phone",
    "address",
    "city",
    "zipCode",
    "country",
] as const;

type PartyField = (typeof PARTY_FIELDS)[number];

export const AUTOFILL_FIELDS = [
    ...PARTY_FIELDS.map((field): `sender.${PartyField}` => `sender.${field}`),
    ...PARTY_FIELDS.map(
        (field): `receiver.${PartyField}` => `receiver.${field}`
    ),
    "details.invoiceNumber",
    "details.invoiceDate",
    "details.dueDate",
    "details.currency",
    "details.paymentTerms",
    "details.discountDetails.amount",
    "details.taxDetails.amount",
    "details.shippingDetails.cost",
] as const;

export type AutofillField = (typeof AUTOFILL_FIELDS)[number];
