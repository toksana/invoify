import type { ReactElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

/** Server-rendered HTML of a component, for markup checks without a DOM. */
export const render = (element: ReactElement): string =>
    renderToStaticMarkup(element);

/**
 * The `type` of every `<button>` in the HTML, `null` when missing. The
 * panel sits inside Invoify's invoice form, where a button without
 * `type="button"` submits the invoice.
 */
export const buttonTypes = (html: string): (string | null)[] =>
    [...html.matchAll(/<button\b([^>]*)>/g)].map(
        ([, attributes]) => /\btype="([^"]*)"/.exec(attributes)?.[1] ?? null
    );

const ENTITIES: Readonly<Record<string, string>> = {
    "&amp;": "&",
    "&lt;": "<",
    "&gt;": ">",
    "&quot;": '"',
    "&#x27;": "'",
};

/** Undoes the entities React's server renderer writes in text. */
const decode = (text: string): string =>
    text.replace(/&(?:amp|lt|gt|quot|#x27);/g, (entity) => ENTITIES[entity]);

/** Text content of every `<button>`, tags stripped and entities decoded. */
export const buttonLabels = (html: string): string[] =>
    [...html.matchAll(/<button\b[^>]*>(.*?)<\/button>/gs)].map(([, inner]) =>
        decode(inner.replace(/<[^>]+>/g, "").trim())
    );
