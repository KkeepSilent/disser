import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/auth";
import { liveResponse } from "@/lib/server/live-market";

export async function POST(request: NextRequest) {
  try {
    return await liveResponse(await request.json(), "restart", request);
  } catch (error) {
    return error instanceof SyntaxError ? NextResponse.json({ error: "Некорректный JSON." }, { status: 400 }) : errorResponse(error);
  }
}
