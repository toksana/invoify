import { faker } from "@faker-js/faker";

import type { WireExtraction, WireItem } from "../wireSchema";

/** Test data for the model's wire answer; shared by the unit tests. */
export const emptyParty = (): WireExtraction["sender"] => ({
    name: null,
    email: null,
    phone: null,
    address: null,
    city: null,
    zipCode: null,
    country: null,
});

export const emptyWire = (
    overrides: Partial<WireExtraction> = {}
): WireExtraction => ({
    sender: emptyParty(),
    receiver: emptyParty(),
    invoiceNumber: null,
    issueDate: null,
    dueDate: { iso: null, relativeDays: null, phrase: null },
    currency: null,
    paymentTerms: null,
    discount: null,
    tax: null,
    shipping: null,
    items: [],
    conflicting: [],
    ...overrides,
});

export const validParty = (): WireExtraction["sender"] => ({
    name: faker.company.name().slice(0, 40),
    email: `${faker.string.alpha(6)}@example.com`.toLowerCase(),
    phone: faker.phone.number().slice(0, 30),
    address: faker.location.streetAddress().slice(0, 60),
    city: faker.location.city().slice(0, 40),
    zipCode: faker.location.zipCode("#####"),
    country: faker.location.country().slice(0, 60),
});

export const item = (overrides: Partial<WireItem> = {}): WireItem => ({
    name: faker.commerce.productName(),
    description: null,
    quantity: "2",
    unitPrice: "100.50",
    ...overrides,
});
