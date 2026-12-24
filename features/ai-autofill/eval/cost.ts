/** USD per million tokens. */
interface ModelPrice {
    input: number;
    output: number;
}

/**
 * Standard first-party prices, for prompts up to 100,000 tokens (a pasted
 * text is at most 12,000 characters). Source, checked 2026-12-24:
 * https://platform.claude.com/docs/en/about-claude/pricing
 */
const PRICES: ReadonlyMap<string, ModelPrice> = new Map([
    ["claude-haiku-5-5", { input: 0.1, output: 0.5 }],
]);

const TOKENS_PER_PRICE_UNIT = 1_000_000;

export interface TokenCount {
    inputTokens: number | undefined;
    outputTokens: number | undefined;
}

/**
 * Cost of the calls in USD; null when the model has no price here or a call
 * did not report its usage, so an unknown cost never reads as a low one.
 */
export const costUsd = (
    modelId: string,
    calls: readonly TokenCount[]
): number | null => {
    const price = PRICES.get(modelId);
    if (price === undefined) return null;
    return calls.reduce<number | null>((sum, call) => {
        const { inputTokens, outputTokens } = call;
        if (sum === null) return null;
        if (inputTokens === undefined || outputTokens === undefined) {
            return null;
        }
        const units = inputTokens * price.input + outputTokens * price.output;
        return sum + units / TOKENS_PER_PRICE_UNIT;
    }, 0);
};
