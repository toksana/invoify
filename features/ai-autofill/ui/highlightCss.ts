/**
 * The "AI suggested" highlight as one CSS rule.
 *
 * Invoify's inputs spread RHF's `field`, so their DOM nodes carry
 * `name="sender.name"` or `name="details.items[0].quantity"`; the date
 * picker and currency select carry `data-field` instead. Selecting by those
 * attributes highlights a field without touching its component.
 */

/** `CSS.escape` in the browser; injected so tests run without a DOM. */
export type CssEscape = (value: string) => string;

/**
 * Theme tokens, so dark mode follows on its own. A `box-shadow` ring takes
 * no space, and the input's own focus ring (also a `box-shadow`, on a more
 * specific `:focus-visible` selector) still shows while the user types.
 */
export const HIGHLIGHT_DECLARATIONS =
    "background-color: hsl(var(--accent)); " +
    "box-shadow: 0 0 0 1px hsl(var(--primary) / 0.5);";

const selectorsFor = (path: string, escape: CssEscape): string[] => {
    const value = escape(path);
    return [`[name="${value}"]`, `[data-field="${value}"]`];
};

/**
 * One rule that highlights every path, or `""` when there is none. Each
 * path is escaped once, so a quote or bracket in it cannot end the
 * attribute value.
 */
export const buildHighlightCss = (
    paths: Iterable<string>,
    escape: CssEscape
): string => {
    const unique = [...new Set(paths)];
    if (unique.length === 0) return "";
    const selectors = unique.flatMap((path) => selectorsFor(path, escape));
    return `${selectors.join(",\n")} {\n    ${HIGHLIGHT_DECLARATIONS}\n}`;
};
