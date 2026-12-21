import { faker } from "@faker-js/faker";
import { describe, expect, it } from "vitest";

import { MAX_TEXT_CHARS, countChars } from "../protocol";
import { brokenBody, streamInit } from "../testing/brokenBody";
import { BODY_UNREADABLE, TEXT_TOO_LONG, readAutofillInput } from "./input";
import { MAX_BODY_BYTES } from "./limits";

const URL = "http://localhost/api/ai-autofill";
const CHUNK_BYTES = 4_096;

const post = (body: string, headers: Record<string, string> = {}) =>
    new Request(URL, {
        method: "POST",
        body,
        headers: { "content-type": "application/json", ...headers },
    });

const postText = (text: unknown) => post(JSON.stringify({ text }));

/**
 * A chunked body with no `Content-Length` that never ends on its own;
 * `pulls` reports how many chunks the reader asked for.
 */
const endlessChunkedPost = () => {
    const chunk = new TextEncoder().encode("x".repeat(CHUNK_BYTES));
    const stats = { pulls: 0, cancelled: false };
    const body = new ReadableStream<Uint8Array>({
        pull: (controller) => {
            stats.pulls += 1;
            controller.enqueue(chunk);
        },
        cancel: () => {
            stats.cancelled = true;
        },
    });
    const request = new Request(URL, {
        method: "POST",
        body,
        // Node's fetch requires `duplex` for a stream body; DOM typings lack it.
        duplex: "half",
    } as RequestInit);
    return { request, stats };
};

describe("readAutofillInput", () => {
    it("returns the text and its length for valid input", async () => {
        // Arrange
        const text = faker.lorem.paragraphs(3);

        // Act
        const result = await readAutofillInput(postText(text));

        // Assert
        expect(result).toEqual({
            ok: true,
            text,
            chars: countChars(text),
        });
    });

    it.each([
        ["empty", ""],
        ["whitespace only", "  \n\t "],
    ])("rejects %s text with 400", async (_label, text) => {
        // Arrange & Act
        const result = await readAutofillInput(postText(text));

        // Assert
        expect(result).toEqual({
            ok: false,
            status: 400,
            error: "Text is empty",
            chars: countChars(text),
        });
    });

    it.each([
        ["invalid JSON", post("{not json")],
        ["missing text", post(JSON.stringify({ body: "x" }))],
        ["non-string text", postText(42)],
    ])("rejects %s with 400", async (_label, request) => {
        // Arrange & Act
        const result = await readAutofillInput(request);

        // Assert
        expect(result.ok).toBe(false);
        expect(result.ok === false && result.status).toBe(400);
    });

    it("accepts exactly MAX_TEXT_CHARS and rejects one more with 413", async () => {
        // Arrange
        const atLimit = "é".repeat(MAX_TEXT_CHARS);
        const overLimit = `${atLimit}é`;

        // Act
        const accepted = await readAutofillInput(postText(atLimit));
        const rejected = await readAutofillInput(postText(overLimit));

        // Assert
        expect(accepted.ok).toBe(true);
        expect(rejected).toEqual({
            ok: false,
            status: 413,
            error: TEXT_TOO_LONG,
            chars: MAX_TEXT_CHARS + 1,
        });
    });

    it("accepts the maximum text even when every emoji is \\u-escaped", async () => {
        // Arrange
        const escaped = "\\ud83d\\ude00".repeat(MAX_TEXT_CHARS);

        // Act
        const result = await readAutofillInput(post(`{"text":"${escaped}"}`));

        // Assert
        expect(result).toMatchObject({ ok: true, chars: MAX_TEXT_CHARS });
    });

    it("rejects an oversized declared body without reading it", async () => {
        // Arrange
        const request = post(JSON.stringify({ text: "short" }), {
            "content-length": String(MAX_BODY_BYTES + 1),
        });

        // Act
        const result = await readAutofillInput(request);

        // Assert
        expect(result).toEqual({
            ok: false,
            status: 413,
            error: TEXT_TOO_LONG,
        });
        expect(request.bodyUsed).toBe(false);
    });

    it("stops reading a chunked body without Content-Length past the cap", async () => {
        // Arrange
        const { request, stats } = endlessChunkedPost();
        const maxPulls = Math.ceil(MAX_BODY_BYTES / CHUNK_BYTES) + 2;

        // Act
        const result = await readAutofillInput(request);

        // Assert
        expect(result).toEqual({
            ok: false,
            status: 413,
            error: TEXT_TOO_LONG,
        });
        expect(stats.cancelled).toBe(true);
        expect(stats.pulls).toBeLessThanOrEqual(maxPulls);
    });

    it("answers 400 when the body stream breaks mid-read, keeping only the error's name", async () => {
        // Arrange
        const sentinel = `SENTINEL-${faker.string.alphanumeric(16)}`;
        const request = new Request(URL, streamInit(brokenBody(sentinel)));

        // Act
        const result = await readAutofillInput(request);

        // Assert
        expect(result).toEqual({
            ok: false,
            status: 400,
            error: BODY_UNREADABLE,
            errorName: "TypeError",
        });
        expect(JSON.stringify(result)).not.toContain(sentinel);
    });

    it("never echoes the input in error messages", async () => {
        // Arrange
        const sentinel = `SENTINEL-${faker.string.alphanumeric(16)}`;
        const requests = [
            post(`{${sentinel}`),
            postText(sentinel.repeat(MAX_TEXT_CHARS)),
        ];

        // Act
        const results = await Promise.all(requests.map(readAutofillInput));

        // Assert
        results.forEach((result) => {
            expect(JSON.stringify(result)).not.toContain(sentinel);
        });
    });
});
