import type { NextConfig } from "next";

function storageOrigin() {
  try {
    const url = new URL(process.env.SUPABASE_URL ?? "");
    if (url.protocol === "https:" || (process.env.NODE_ENV === "development" && url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))) return ` ${url.origin}`;
  } catch { /* Storage is optional for deployments without a database. */ }
  return "";
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  outputFileTracingIncludes: { "/api/telegram/webhook": ["./node_modules/dejavu-fonts-ttf/ttf/DejaVuSans.ttf"] },
  poweredByHeader: false,
  // Guests can skip rendering the protected trading page. The page still
  // validates any supplied session against the database.
  async redirects() {
    return [{ source: "/", missing: [{ type: "cookie", key: "trademind_user" }], destination: "/login", permanent: false }];
  },
  async headers() {
    return [{
      source: "/:path*",
      headers: [
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        { key: "Content-Security-Policy", value: `default-src 'self'; script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; frame-src https://www.youtube-nocookie.com; media-src 'self' blob:${storageOrigin()}; connect-src 'self'${storageOrigin()}${process.env.NODE_ENV === "development" ? " ws: wss:" : ""}; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'` },
        { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" }
      ]
    }];
  }
};

export default nextConfig;
