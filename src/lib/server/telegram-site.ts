// The bot sends one-time codes only to an explicitly configured deployment.
export function telegramSettingsUrl(value: string | undefined) {
  if (!value) throw new Error("SITE_URL is required for Telegram account linking");
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash)
    throw new Error("SITE_URL must be an HTTPS origin");
  return new URL("/account/settings", url.origin).href;
}
