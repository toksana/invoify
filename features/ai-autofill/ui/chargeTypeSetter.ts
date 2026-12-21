import type { SetChargeType } from "../applyToForm";
import type { ChargeField } from "../mapper";

/** `ChargesContext`'s type setters, as `useChargesContext()` returns them. */
export interface ChargeTypeSetters {
    setDiscountType: (type: string) => void;
    setTaxType: (type: string) => void;
    setShippingType: (type: string) => void;
}

/** Routes each charge to the `ChargesContext` setter that owns its type. */
export const chargeTypeSetter = ({
    setDiscountType,
    setTaxType,
    setShippingType,
}: ChargeTypeSetters): SetChargeType => {
    const setters: Readonly<Record<ChargeField, (type: string) => void>> = {
        "details.discountDetails.amount": setDiscountType,
        "details.taxDetails.amount": setTaxType,
        "details.shippingDetails.cost": setShippingType,
    };
    return (field, type) => setters[field](type);
};
