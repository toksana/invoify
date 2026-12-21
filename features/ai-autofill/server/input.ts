import { z } from "zod";

import { MAX_TEXT_CHARS, countChars } from "../protocol";
import { MAX_BODY_BYTES } from "./limits";

export type InputResult =
    | { ok: true; text: string; chars: number }
    | {
          ok: false;
          status: 400 | 413;
          error: string;
          /** Length of the text when it got that far; for logs only. */
          chars?: number;
          /** Name of the error that broke the body stream; for logs only. */
          errorName?: string;
      };

const BodySchema = z.object({ text: z.string() });

/** One message for both size checks, so the UI has one thing to show. */
export const TEXT_TOO_LONG = `Text is longer than ${MAX_TEXT_CHARS} characters`;

/** Answer for a body stream that broke while being read. */
export const BODY_UNREADABLE = "Could not read the request body";

const fail = (
    status: 400 | 413,
    error: string,
    chars?: number
): InputResult => ({ ok: false, status, error, chars });

type BodyRead =
    | { kind: "ok"; raw: string }
    | { kind: "too_large" }
    | { kind: "unreadable"; errorName: string };

/**
 * Reads the body as a stream and stops as soon as it passes `maxBytes`, so a
 * chunked body without `Content-Length` is never buffered whole.
 */
const readChunksCapped = async (
    body: ReadableStream<Uint8Array>,
    maxBytes: number
): Promise<BodyRead> => {
    const reader = body.getReader();
    const chunks: Uint8Array[] = [];
    let bytes = 0;

    for (;;) {
        const { done, value } = await reader.read();
        if (done) {
            return {
                kind: "ok",
                raw: new TextDecoder().decode(Buffer.concat(chunks)),
            };
        }
        bytes += value.byteLength;
        if (bytes > maxBytes) {
            await reader.cancel();
            return { kind: "too_large" };
        }
        chunks.push(value);
    }
};

/**
 * The capped body, or `unreadable` when the stream fails mid-read (the
 * client went away, a broken upload). Only the error's name is kept: its
 * message is not ours to log.
 */
const readBodyCapped = async (
    req: Request,
    maxBytes: number
): Promise<BodyRead> => {
    if (req.body === null) return { kind: "ok", raw: "" };
    try {
        return await readChunksCapped(req.body, maxBytes);
    } catch (error) {
        const errorName = error instanceof Error ? error.name : "Unknown";
        return { kind: "unreadable", errorName };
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

    const body = await readBodyCapped(req, MAX_BODY_BYTES);
    if (body.kind === "too_large") return fail(413, TEXT_TOO_LONG);
    if (body.kind === "unreadable") {
        return {
            ok: false,
            status: 400,
            error: BODY_UNREADABLE,
            errorName: body.errorName,
        };
    }

    const parsedJson = parseJson(body.raw);
    if (!parsedJson.ok) return fail(400, "Request body is not valid JSON");

    const parsed = BodySchema.safeParse(parsedJson.json);
    if (!parsed.success) return fail(400, "Expected { text: string }");

    const { text } = parsed.data;
    const chars = countChars(text);
    if (text.trim() === "") return fail(400, "Text is empty", chars);
    if (chars > MAX_TEXT_CHARS) return fail(413, TEXT_TOO_LONG, chars);

    return { ok: true, text, chars };
};
