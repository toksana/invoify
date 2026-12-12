import { AUTOFILL_FIELDS } from "../fields";
import type { AutofillResult, Extractor } from "../types";

/**
 * Temporary extractor until the model call lands (slice 5): reports every
 * field as missing without calling any provider, so the endpoint, limits and
 * kill switch can ship and be tested on their own.
 */
export const stubExtractor: Extractor = async (): Promise<AutofillResult> => ({
    values: {},
    items: [],
    missingFields: [...AUTOFILL_FIELDS],
    ambiguousFields: [],
    invalidFields: [],
});
