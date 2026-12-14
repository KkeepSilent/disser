import { NextRequest, NextResponse } from "next/server";

export function middleware(request: NextRequest) {
  const token = request.cookies.get("trademind_user")?.value;
  const staff = request.cookies.get("trademind_staff")?.value;
  const valid = (value?: string) => Boolean(value && /^[a-f0-9]{64}$/.test(value));
  if (valid(token) || (request.nextUrl.pathname.startsWith("/api/users") && valid(staff))) return NextResponse.next();
  if (request.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Требуется вход в систему." }, { status: 401, headers: { "Cache-Control": "no-store" } });
  return NextResponse.redirect(new URL("/auth/signin", request.url));
}

export const config = { matcher: ["/simulator", "/api/trades/:path*", "/api/simulations/:path*", "/api/users/:path*"] };
