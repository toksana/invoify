/**
 * Neither the first answer nor the retry could be read as an object
 * matching the wire schema, so there is nothing to salvage.
 */
export class ValidationRetryFailedError extends Error {
    constructor() {
        super("No valid answer after one retry");
        this.name = "ValidationRetryFailedError";
    }
}
