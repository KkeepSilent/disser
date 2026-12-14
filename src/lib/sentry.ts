export async function captureServerError(error: unknown, area = "server") {
  const configured = process.env.SENTRY_DSN;
  if (!configured) return false;
  try {
    const dsn = new URL(configured);
    const project = dsn.pathname.split("/").filter(Boolean).pop();
    if (dsn.protocol !== "https:" || !dsn.username || !project || !/^\d+$/.test(project)) return false;
    const eventId = crypto.randomUUID().replace(/-/g, "");
    const message = (error instanceof Error ? error.message : "Unhandled application error").slice(0, 1000)
      .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/gi, "[email]").replace(/(password|token|key|secret)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]");
    const event = { event_id: eventId, timestamp: Date.now() / 1000, platform: "javascript", level: "error", environment: process.env.NODE_ENV, release: process.env.VERCEL_GIT_COMMIT_SHA, exception: { values: [{ type: error instanceof Error ? error.name : "Error", value: message }] }, tags: { area } };
    const envelope = `${JSON.stringify({ event_id: eventId, sent_at: new Date().toISOString(), dsn: configured })}\n${JSON.stringify({ type: "event" })}\n${JSON.stringify(event)}\n`;
    const endpoint = `${dsn.origin}${dsn.pathname.slice(0, dsn.pathname.lastIndexOf("/"))}/api/${project}/envelope/?sentry_version=7&sentry_key=${encodeURIComponent(dsn.username)}`;
    const response = await fetch(endpoint, { method: "POST", body: envelope, headers: { "Content-Type": "application/x-sentry-envelope" }, signal: AbortSignal.timeout(3000) });
    return response.ok;
  } catch { return false; }
}

export function captureClientError(error: unknown) {
  if (typeof window === "undefined") return;
  const value = error instanceof Error ? error : new Error(typeof error === "string" ? error : "Unhandled browser error");
  void fetch("/api/telemetry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: value.name, message: value.message.slice(0, 1000) }), keepalive: true }).catch(() => {});
}
