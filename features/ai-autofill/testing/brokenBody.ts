/**
 * A request body that sends one chunk and then fails, as a stream does
 * when the client goes away mid-upload. The error's message carries
 * `message`, so a test can check it never reaches an answer or a log.
 */
export const brokenBody = (message: string): ReadableStream<Uint8Array> => {
    let sent = false;
    return new ReadableStream<Uint8Array>({
        pull: (controller) => {
            if (sent) {
                controller.error(new TypeError(message));
                return;
            }
            sent = true;
            controller.enqueue(new TextEncoder().encode('{"text":"'));
        },
    });
};

/** `RequestInit` for a stream body; Node's fetch needs `duplex`, DOM typings lack it. */
export const streamInit = (body: ReadableStream<Uint8Array>): RequestInit =>
    ({ method: "POST", body, duplex: "half" }) as RequestInit;
