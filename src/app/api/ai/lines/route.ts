import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { readUpload } from "@/lib/uploads";
import { aiFileKey, aiModels } from "@/lib/ai-read/models";

/**
 * The line-reading AI's weights (ai/lines/<version>.json in file storage), for the takeoff page's Find walls — it runs in the
 * browser. Signed-in people only; kept by the browser per version (`?v=`, src/lib/ai-read/models.ts).
 */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const models = await aiModels();
  if (!models?.lines) return new NextResponse("Not found", { status: 404 });
  try {
    const body = await readUpload(aiFileKey("lines", models.lines));
    return new NextResponse(new Uint8Array(body), { headers: { "Content-Type": "application/json", "Cache-Control": "private, max-age=604800, immutable" } });
  } catch {
    return new NextResponse("Not found", { status: 404 });
  }
}
