import { z } from "zod";

import { MAX_BODY_BYTES, MAX_TEXT_CHARS } from "./limits";

export type InputResult =
    | { ok: true; text: string; chars: number }
    | {
          ok: false;
          status: 400 | 413;
          error: string;
          /** Length of the text when it got that far; for logs only. */
          chars?: number;
      };

const BodySchema = z.object({ text: z.string() });

/** One message for both size checks, so the UI has one thing to show. */
export const TEXT_TOO_LONG = `Text is longer than ${MAX_TEXT_CHARS} characters`;

const fail = (
    status: 400 | 413,
    error: string,
    chars?: number
): InputResult => ({ ok: false, status, error, chars });

/** Code points, so an emoji or a surrogate pair counts as one character. */
export const countChars = (text: string): number => Array.from(text).length;

/**
 * Reads the body as a stream and stops as soon as it passes `maxBytes`, so a
 * chunked body without `Content-Length` is never buffered whole.
 * Returns null when the body is too large.
 */
const readBodyCapped = async (
    req: Request,
    maxBytes: number
): Promise<string | null> => {
    if (req.body === null) return "";
    const reader = req.body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;

    for (;;) {
        const { done, value } = await reader.read();
        if (done) return new TextDecoder().decode(Buffer.concat(chunks));
        bytes += value.byteLength;
        if (bytes > maxBytes) {
            await reader.cancel();
            return null;
        }
        chunks.push(value);
    }
};

const parseJson = (
    raw: string
): { ok: true; json: unknown } | { ok: false } => {
    try {
        return { ok: true, json: JSON.parse(raw) };
    } catch (error) {
        if (error instanceof SyntaxError) return { ok: false };
        throw error;
    }
};

/**
 * Reads `{ text }` from the request: body size cap, JSON shape, then the
 * empty and character-length rules. Error messages never echo the input.
 */
export const readAutofillInput = async (req: Request): Promise<InputResult> => {
    const declared = Number(req.headers.get("content-length") ?? "0");
    if (declared > MAX_BODY_BYTES) return fail(413, TEXT_TOO_LONG);

    const raw = await readBodyCapped(req, MAX_BODY_BYTES);
    if (raw === null) return fail(413, TEXT_TOO_LONG);

    const parsedJson = parseJson(raw);
    if (!parsedJson.ok) return fail(400, "Request body is not valid JSON");

    const parsed = BodySchema.safeParse(parsedJson.json);
    if (!parsed.success) return fail(400, "Expected { text: string }");

    const { text } = parsed.data;
    const chars = countChars(text);
    if (text.trim() === "") return fail(400, "Text is empty", chars);
    if (chars > MAX_TEXT_CHARS) return fail(413, TEXT_TOO_LONG, chars);

    return { ok: true, text, chars };
};
