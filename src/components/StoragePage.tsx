"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { useLanguage } from "@/components/LanguageProvider";
import { storageAssets, type StorageAsset, type StorageState } from "@/lib/storage";
import type { AppUser } from "@/lib/server/auth";
import type { StaffUser } from "@/lib/server/staff-auth";

export function StoragePage({ user, staff }: { user: AppUser; staff: StaffUser | null }) {
  const { t, formatMoney } = useLanguage();
  const [state, setState] = useState<StorageState | null>(null), [error, setError] = useState(""), [busy, setBusy] = useState(false);
  const mutating = useRef(false), generation = useRef(0);
  const load = useCallback(async () => {
    if (mutating.current) return;
    const revision = generation.current;
    try { const r = await fetch("/api/storage", { cache: "no-store", signal: AbortSignal.timeout(15000) }); const data = await r.json(); if (!r.ok) throw new Error(data.error); if (revision === generation.current) { setState(data); setError(""); } }
    catch (e) { setError(e instanceof Error ? e.message : "Котировки недоступны"); }
  }, []);
  useEffect(() => { void load(); const interval = setInterval(() => { if (!document.hidden) void load(); }, 300000); const visible = () => { if (!document.hidden) void load(); }; document.addEventListener("visibilitychange", visible); return () => { clearInterval(interval); document.removeEventListener("visibilitychange", visible); }; }, [load]);
  async function order(symbol: string, action: string, quantity: string, requestId: string) {
    if (mutating.current) throw new Error("Подождите");
    mutating.current = true; generation.current++; setBusy(true); setError("");
    try {
      const r = await fetch("/api/storage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ symbol, action, quantity, request_id: requestId }), signal: AbortSignal.timeout(20000) });
      const data = await r.json(); if (!r.ok) throw new Error(data.error); setState(data);
    } finally { mutating.current = false; generation.current++; setBusy(false); }
  }
  return <main className="mx-auto min-h-screen w-full max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
    <AppHeader username={user.username} balance={state?.balance ?? user.balance} staff={staff} />
    <section className="panel rounded-lg p-5"><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><h2 className="text-2xl">{t("Хранилище")}</h2><span className="rounded bg-paper px-3 py-2 text-sm">{t("Виртуальные активы")} · {formatMoney(state?.balance ?? user.balance)}</span></div>
      {error && <p role="alert" className="mb-4 text-coral-deep">{t(error)} <button onClick={() => void load()} className="min-h-11 underline">{t("Повторить")}</button></p>}
      {state && !state.quotes_available && <p role="alert" className="mb-3 text-coral-deep">{t("Котировки недоступны")}</p>}
      {!state ? <p role="status">{t("Загрузка…")}</p> : <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{storageAssets.map(asset => {
        const saved = state.assets.find(a => a.symbol === asset.symbol); return saved && <AssetCard key={asset.symbol} asset={saved} name={asset.name} disabled={busy} quotesAvailable={state.quotes_available} onOrder={order} />;
      })}</div>}
    </section>
  </main>;
}
function AssetCard({ asset, name, disabled, quotesAvailable, onOrder }: { asset: StorageAsset; name: string; disabled: boolean; quotesAvailable: boolean; onOrder: (symbol: string, action: string, quantity: string, key: string) => Promise<void> }) {
  const { t, formatMoney, language } = useLanguage();
  const [quantity, setQuantity] = useState(""), [action, setAction] = useState("buy"), [error, setError] = useState(""), [notice, setNotice] = useState("");
  // Keep the same id on an uncertain network retry. A changed order gets a fresh id.
  const attempt = useRef<{ payload: string; id: string } | null>(null);
  const qty = Number(quantity), valid = /^\d{1,12}(\.\d{1,12})?$/.test(quantity) && qty > 0;
  const amount = (v: number) => Number(v).toLocaleString(language === "en" ? "en-US" : "ru-RU", { maximumFractionDigits: 12 });
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (!valid || disabled) return; setError(""); setNotice("");
    const payload = JSON.stringify([asset.symbol, action, quantity]);
    if (attempt.current?.payload !== payload) attempt.current = { payload, id: crypto.randomUUID() };
    try { await onOrder(asset.symbol, action, quantity, attempt.current.id); attempt.current = null; setQuantity(""); setNotice("Готово"); }
    catch (e) { setError(e instanceof Error ? e.message : "Не удалось выполнить запрос."); }
  }
  return <article className="rounded-lg bg-paper p-4"><div className="flex justify-between gap-2"><h3 className="text-lg">{asset.symbol} <span className="font-body text-xs text-muted">{name}</span></h3><span className="text-sm font-semibold tabular-nums">{asset.price_usd === null ? "—" : formatMoney(Number(asset.price_usd))}</span></div>
    <dl className="my-4 grid grid-cols-2 gap-3 text-sm"><div><dt className="text-muted">{t("Доступно")}</dt><dd className="break-all font-semibold">{amount(asset.available)}</dd></div><div><dt className="text-muted">Earn · {Number(asset.apr)}% APR</dt><dd className="break-all font-semibold">{amount(asset.staked)}</dd></div></dl>
    <form onSubmit={submit} className="space-y-3"><div role="group" aria-label={t("Действие")} className="grid grid-cols-4 gap-1">{[["buy", "Купить"], ["sell", "Продать"], ["stake", "Earn"], ["unstake", "Забрать"]].map(([value, label]) => <button key={value} type="button" aria-pressed={action === value} disabled={disabled} onClick={() => { setAction(value); setQuantity(""); setError(""); setNotice(""); }} className={`min-h-11 rounded px-1 text-xs font-semibold disabled:opacity-40 ${action === value ? "bg-accent text-white" : "bg-white text-ink hover:bg-accent/10"}`}>{t(label)}</button>)}</div>
      <label className="block text-sm">{t("Количество")} · {asset.symbol}<input inputMode="decimal" required value={quantity} maxLength={25} disabled={disabled} onChange={e => { setQuantity(e.target.value.replace(",", ".")); setError(""); setNotice(""); }} className="mt-1 min-h-11 w-full rounded border border-ink/20 px-3" /></label>
      <div className="min-h-5 text-xs text-muted">{action === "stake" || action === "unstake" ? `${t("Начисление")} 00:00 UTC` : valid && asset.price_usd ? `≈ ${formatMoney(qty * Number(asset.price_usd))}` : ""}</div>
      <button disabled={disabled || !valid || (["buy", "sell"].includes(action) && !quotesAvailable)} className="min-h-11 w-full rounded bg-accent px-4 font-semibold text-white disabled:opacity-40">{t(disabled ? "Обработка…" : action === "buy" ? "Купить" : action === "sell" ? "Продать" : action === "stake" ? "Earn" : "Забрать")}</button>
    </form>{asset.quoted_at && <time className="mt-2 block text-xs text-muted" dateTime={asset.quoted_at}>{new Date(asset.quoted_at).toLocaleTimeString(language === "en" ? "en-US" : "ru-RU", { timeZone: "UTC" })} UTC · CoinGecko</time>}{error && <p role="alert" className="mt-3 text-sm text-coral-deep">{t(error)}</p>}{notice && <p role="status" className="mt-3 text-sm">{t(notice)}</p>}
  </article>;
}
