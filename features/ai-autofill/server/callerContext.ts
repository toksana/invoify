import type { NextRequest } from "next/server";

import { getClientKey } from "@/lib/server/rateLimit";

export interface CallerContext {
    /** Key used for per-caller rate limiting. */
    clientKey: string;
}

/**
 * Who is calling. In this standalone demo that is the client IP (spoofable,
 * so it gates abuse, not authorisation). In a multi-tenant SaaS this is the
 * seam for `userId` / `orgId` from the session and for permission checks —
 * rate limits would then key on the account instead of the address.
 */
export const resolveCallerContext = (req: NextRequest): CallerContext => ({
    clientKey: getClientKey(req),
});
