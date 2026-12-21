"use client";

import { isAiAutofillEnabledClient } from "../flags";
import { AutofillPanel } from "./AutofillPanel";

/**
 * The feature's only entry point in Invoify's form. With
 * `NEXT_PUBLIC_AI_AUTOFILL_ENABLED` off it renders nothing.
 */
export const AiAutofillMount = () =>
    isAiAutofillEnabledClient() ? <AutofillPanel /> : null;
