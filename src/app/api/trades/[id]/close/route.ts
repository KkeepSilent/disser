import { NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/auth";
import { liveResponse } from "@/lib/server/live-market";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await context.params;
    return await liveResponse({ ...await request.json(), trade_id: id }, "close", request);
  } catch (error) {
    return error instanceof SyntaxError ? NextResponse.json({ error: "Некорректный JSON." }, { status: 400 }) : errorResponse(error);
  }
}
