import { captureServerError } from "@/lib/sentry";
import { enforceRequestLimit } from "@/lib/server/rate-limit";
import { sameOrigin } from "@/lib/server/staff-auth";

export async function POST(request: Request) {
  try {
    sameOrigin(request);
    if (!process.env.SENTRY_DSN) return new Response(null, { status: 204 });
    await enforceRequestLimit(request, "telemetry", 10);
    const body = await request.json();
    if (typeof body?.message !== "string" || body.message.length > 1000) return new Response(null, { status: 400 });
    const error = new Error(body.message);
    error.name = typeof body.name === "string" ? body.name.slice(0, 80) : "BrowserError";
    await captureServerError(error, "browser");
    return new Response(null, { status: 204 });
  } catch { return new Response(null, { status: 204 }); }
}
