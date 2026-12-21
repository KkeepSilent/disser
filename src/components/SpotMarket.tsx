"use client";
import { localeOf } from "@/lib/translations";
import { useEffect, useState } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AssetCard } from "./StoragePage";
import { useStorageWallet } from "./useStorageWallet";
import { useLanguage } from "./LanguageProvider";
import { freshQuote, storageAssets, type StorageSymbol } from "@/lib/storage";

type Market = {
  quotes: { quoted_at: string; price_usd: number }[];
  trades: { id: string; symbol: string; action: string; price_usd: number; quantity: number; cash_delta: number; created_at: string }[];
  count: number;
};

export function SpotMarket({ onBalanceChange }: { onBalanceChange: (balance: number) => void }) {
  const { t, language } = useLanguage();
  const wallet = useStorageWallet();
  const [symbol, setSymbol] = useState<StorageSymbol>("BTC");
  const [page, setPage] = useState(1);
  const [market, setMarket] = useState<Market | null>(null);
  const [error, setError] = useState("");
  const [retry, setRetry] = useState(0);
  const asset = wallet.state?.assets.find(a => a.symbol === symbol);
  useEffect(() => { if (wallet.state) onBalanceChange(wallet.state.balance); }, [wallet.state, onBalanceChange]);
  useEffect(() => {
    if (!wallet.state) return;
    const controller = new AbortController();
    setError("");
    void fetch(`/api/storage/market?symbol=${symbol}&page=${page}`, { cache: "no-store", signal: controller.signal }).then(async response => {
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (!controller.signal.aborted) setMarket(data);
    }).catch(e => { if (!controller.signal.aborted) setError(e.message); });
    return () => controller.abort();
  }, [symbol, page, wallet.state, retry]);
  const usd = (n: number) => n.toLocaleString(localeOf(language), { style: "currency", currency: "USD", maximumFractionDigits: n < 1 ? 6 : 2 });
  const time = (stamp: string) => new Date(stamp).toLocaleTimeString(language, { hour: "2-digit", minute: "2-digit", timeZone: "UTC" });
  function changePage(next: number) { setMarket(null); setPage(next); }
  return <section className="panel space-y-4 rounded-lg p-5">
    <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-xl">{symbol}/USD</h2>
      <select aria-label={t("Торговая валюта")} className="rounded border bg-white p-2" disabled={wallet.busy} value={symbol} onChange={e => { setSymbol(e.target.value as StorageSymbol); changePage(1); }}>
        {storageAssets.map(a => <option key={a.symbol} value={a.symbol}>{a.name} · {a.symbol}</option>)}
      </select>
    </div>
    {(wallet.error || error) && <p role="alert">{t(wallet.error || error)} <button className="underline" onClick={() => { void wallet.load(); setRetry(x => x + 1); }}>{t("Повторить")}</button></p>}
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0"><p className="mb-2 text-sm">CoinGecko · USD · UTC</p>
        <div className="h-72" role="img" aria-label={`${symbol}/USD · ${asset?.price_usd ? usd(asset.price_usd) : "—"}`}>
          {market?.quotes.length ? <ResponsiveContainer width="100%" height="100%"><LineChart data={market.quotes}>
            <CartesianGrid stroke="var(--chart-grid)" /><XAxis dataKey="quoted_at" tickFormatter={time} minTickGap={45} />
            <YAxis domain={["auto","auto"]} tickFormatter={usd} width={90} orientation="right" />
            <Tooltip formatter={v => usd(Number(v))} labelFormatter={v => new Date(v).toLocaleString(language, { timeZone: "UTC" }) + " UTC"} />
            <Line dataKey="price_usd" stroke="var(--chart-ma-fast)" dot={{ r: 2 }} isAnimationActive={false} />
          </LineChart></ResponsiveContainer> : <p>{t(market ? "Котировки недоступны" : "Загрузка…")}</p>}
        </div>
      </div>
      {asset && <AssetCard key={symbol} spot asset={asset} name={storageAssets.find(a => a.symbol === symbol)!.name}
        quotesAvailable={freshQuote(asset)} disabled={wallet.busy}
        onOrder={async (...args) => { await wallet.order(...args); setPage(1); }} />}
    </div>
    {wallet.state && wallet.state.short_reserve>0 && <p>{t("Свободно для покупки")}: {usd(Math.max(0,wallet.state.balance-wallet.state.short_reserve))}</p>}
    {asset && !freshQuote(asset) && <p role="status">{t("Обновите цены перед сделкой.")}</p>}
    <h3 className="text-lg">{t("Журнал сделок")} · {symbol}</h3>
    {market && <><ul className="divide-y divide-ink/10">{market.trades.map(item => <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2 text-sm">
      <span>{t(item.action === "buy" ? "Купить" : "Продать")} · {item.quantity} {item.symbol}</span>
      <span>{usd(item.price_usd)} · {new Date(item.created_at).toLocaleString(language)}</span>
    </li>)}</ul>{!market.count && <p>{t("Сделок пока нет")}</p>}
    {market.count > 5 && <div className="flex items-center gap-4"><button disabled={page === 1} onClick={() => changePage(page - 1)}>{t("Назад")}</button>{page} / {Math.ceil(market.count / 5)}<button disabled={page * 5 >= market.count} onClick={() => changePage(page + 1)}>{t("Далее")}</button></div>}</>}
  </section>;
}
