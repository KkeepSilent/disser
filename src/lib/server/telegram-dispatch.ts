// Telegram's successful HTTP status alone does not establish a successful send.
// A lost transport response is ambiguous; retain the lease and retry later.
export async function deliveryOutcome(response: Response, now = Date.now()): Promise<{ nextTry: string | null } | null> {
  const body: unknown = await response.json().catch(() => null);
  const data = body && typeof body === "object" ? body as { ok?: unknown; parameters?: { retry_after?: unknown } } : null;
  if (response.ok && data?.ok === true) return { nextTry: null };
  if (response.status === 403 || response.status === 400) return { nextTry: null };
  if (response.status === 429) {
    const retry = data?.parameters?.retry_after;
    if (typeof retry === "number" && Number.isSafeInteger(retry) && retry > 0) {
      // Respect the current five-minute minimum; reject implausibly unbounded dates.
      const seconds = Math.max(300, retry);
      if (seconds <= 30 * 86400) return { nextTry: new Date(now + seconds * 1000).toISOString() };
    }
  }
  return null;
}
