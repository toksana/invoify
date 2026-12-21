import type { NextRequest, NextResponse } from "next/server";

import { createDefaultDeps } from "@/features/ai-autofill/server/defaultDeps";
import { handleAutofill } from "@/features/ai-autofill/server/handler";
import { modelGenerate } from "@/features/ai-autofill/server/modelGenerate";

export const runtime = "nodejs";
export const maxDuration = 30;

const deps = createDefaultDeps(modelGenerate);

export const POST = (req: NextRequest): Promise<NextResponse> =>
    handleAutofill(req, deps);
