/**
 * Feature flags for AI autofill.
 *
 * Two variables because the server and the browser read different
 * environments: `NEXT_PUBLIC_*` is inlined into the client bundle at build
 * time, while `AI_AUTOFILL_ENABLED` stays server-only and is the real kill
 * switch for the endpoint. Each is read through a literal `process.env.X`
 * access, which is what Next needs to inline the public one.
 */

/** Only an explicit "true" enables the feature; anything else is off. */
export const parseFlag = (value: string | undefined): boolean =>
    value?.trim().toLowerCase() === "true";

export const isAiAutofillEnabledServer = (): boolean =>
    parseFlag(process.env.AI_AUTOFILL_ENABLED);

export const isAiAutofillEnabledClient = (): boolean =>
    parseFlag(process.env.NEXT_PUBLIC_AI_AUTOFILL_ENABLED);
