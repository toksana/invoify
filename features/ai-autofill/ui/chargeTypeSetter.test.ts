import { faker } from "@faker-js/faker";
import { describe, expect, it, vi } from "vitest";

import type { ChargeField } from "../mapper";
import { chargeTypeSetter } from "./chargeTypeSetter";

const fakeSetters = () => ({
    setDiscountType: vi.fn(),
    setTaxType: vi.fn(),
    setShippingType: vi.fn(),
});

describe("chargeTypeSetter", () => {
    it.each<
        [ChargeField, "setDiscountType" | "setTaxType" | "setShippingType"]
    >([
        ["details.discountDetails.amount", "setDiscountType"],
        ["details.taxDetails.amount", "setTaxType"],
        ["details.shippingDetails.cost", "setShippingType"],
    ])("sends %s to %s only", (field, owner) => {
        // Arrange
        const setters = fakeSetters();
        const type = faker.helpers.arrayElement([
            "amount",
            "percentage",
        ] as const);

        // Act
        chargeTypeSetter(setters)(field, type);

        // Assert
        Object.entries(setters).forEach(([name, setter]) => {
            expect(setter.mock.calls).toEqual(name === owner ? [[type]] : []);
        });
    });
});
