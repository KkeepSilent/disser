import { NextRequest, NextResponse } from "next/server";
import { errorResponse } from "@/lib/server/auth";
import { liveResponse } from "@/lib/server/live-market";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    return await liveResponse(Object.fromEntries(request.nextUrl.searchParams), "get", request);
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (!["pause", "resume", "speed"].includes(body?.action)) {
      return NextResponse.json({ error: "Неизвестное действие." }, { status: 400 });
    }
    return await liveResponse(body, body.action, request);
  } catch (error) {
    return error instanceof SyntaxError ? NextResponse.json({ error: "Некорректный JSON." }, { status: 400 }) : errorResponse(error);
  }
}
