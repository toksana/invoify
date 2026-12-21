import { useCallback } from "react";
import { useFormContext } from "react-hook-form";

import { useChargesContext } from "@/contexts/ChargesContext";
import type { InvoiceType } from "@/types";

import { safeApplyAutofill } from "../applyToForm";
import type { ItemsMode, SafeApplyResult } from "../applyToForm";
import type { AutofillResult } from "../types";
import { chargeTypeSetter } from "./chargeTypeSetter";
import { mapOptionsAt } from "./mapOptions";

export type ApplyAutofill = (
    result: AutofillResult,
    mode: ItemsMode
) => SafeApplyResult;

/**
 * Writes an answer into the form and `ChargesContext`. It is mapped again
 * at apply time, so a due term counts from the invoice date in the form
 * now, not when the preview was shown.
 */
export const useApplyAutofill = (): ApplyAutofill => {
    const form = useFormContext<InvoiceType>();
    const { setDiscountType, setTaxType, setShippingType } =
        useChargesContext();

    return useCallback(
        (result, mode) => {
            const target = {
                form,
                setChargeType: chargeTypeSetter({
                    setDiscountType,
                    setTaxType,
                    setShippingType,
                }),
            };
            const options = mapOptionsAt(
                new Date(),
                form.getValues("details.invoiceDate")
            );
            return safeApplyAutofill(target, result, options, mode);
        },
        [form, setDiscountType, setTaxType, setShippingType]
    );
};
