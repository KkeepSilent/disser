const { TELEGRAM_BOT_TOKEN, TELEGRAM_WEBHOOK_SECRET } = process.env;
const origin = new URL(process.argv[2]);
const configured = new URL(process.env.SITE_URL ?? "");
if (origin.protocol !== "https:" || origin.href !== origin.origin + "/" ||
    configured.href !== configured.origin + "/" || origin.origin !== configured.origin || !TELEGRAM_BOT_TOKEN || !/^[\w-]{32,256}$/.test(TELEGRAM_WEBHOOK_SECRET ?? "")) {
  throw new Error("Provide an HTTPS site origin matching SITE_URL, TELEGRAM_BOT_TOKEN and a 32–256 character TELEGRAM_WEBHOOK_SECRET.");
}
const response = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/setWebhook`, {
  method: "POST", headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ url: new URL("/api/telegram/webhook", origin).href,
    secret_token: TELEGRAM_WEBHOOK_SECRET, allowed_updates: ["message"] })
});
if (!response.ok || !(await response.json()).ok) throw new Error(`Webhook setup failed (HTTP ${response.status}).`);
console.log("Telegram webhook registered.");
