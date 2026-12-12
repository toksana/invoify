import type { NextRequest, NextResponse } from "next/server";

import { createDefaultDeps } from "@/features/ai-autofill/server/defaultDeps";
import { handleAutofill } from "@/features/ai-autofill/server/handler";
import { stubExtractor } from "@/features/ai-autofill/server/stubExtractor";

export const runtime = "nodejs";
export const maxDuration = 30;

const deps = createDefaultDeps(stubExtractor);

export const POST = (req: NextRequest): Promise<NextResponse> =>
    handleAutofill(req, deps);
