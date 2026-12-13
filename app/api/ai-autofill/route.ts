import type { NextRequest, NextResponse } from "next/server";

import { createDefaultDeps } from "@/features/ai-autofill/server/defaultDeps";
import { createExtractor } from "@/features/ai-autofill/server/extract";
import { handleAutofill } from "@/features/ai-autofill/server/handler";
import { modelGenerate } from "@/features/ai-autofill/server/modelGenerate";

export const runtime = "nodejs";
export const maxDuration = 30;

const deps = createDefaultDeps(createExtractor({ generate: modelGenerate }));

export const POST = (req: NextRequest): Promise<NextResponse> =>
    handleAutofill(req, deps);
