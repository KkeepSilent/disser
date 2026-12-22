"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { ClassPracticeState, ClassSummary } from "@/lib/classes";
import { formatMoney, formatSignedMoney, formatSpotUsd } from "@/lib/format";
import { staffRequest } from "@/lib/staff-request";
import { freshQuote, settlementUsd, storageAssets, validStorageQuantity } from "@/lib/storage";
import { useLanguage } from "./LanguageProvider";

export function ClassSummaryList({ classes, practice = false }: { classes: ClassSummary[]; practice?: boolean }) {
  const { t, language } = useLanguage();
  const [selected, setSelected] = useState("");
  if (!classes.length) return null;
  return <section id="classes" className="panel my-5 space-y-4 rounded-lg p-5">
    <h2 className="text-xl">{t("Практика в классе")}</h2>
    <p className="text-sm text-muted">{t("У каждого класса свой баланс в USD. Личный счёт и хранилище не меняются.")}</p>
    {classes.map(room => {
      const open = selected === room.id;
      return <article key={room.id} className="min-w-0 space-y-3 rounded-lg bg-paper p-4">
        <h3 className="break-words text-lg">{room.name}</h3>
        <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
          {[
            [t("Прочитано уроков"), room.read + "/" + room.lessons],
            [t("Проверено тестов"), room.submitted + "/" + room.lessons],
            [t("Сделки"), room.trades],
            [t("Доступно"), formatMoney(room.available, language)],
            [t("В позициях"), formatMoney(room.reserved, language)],
            [t("Результат"), formatSignedMoney(room.result, language)]
          ].map(([label, value]) => <div key={label}><dt className="text-muted">{label}</dt>
            <dd className="break-words font-semibold tabular-nums">{value}</dd></div>)}
        </dl>
        {practice ? <button className="class-button" aria-expanded={open} onClick={() => setSelected(open ? "" : room.id)}>
          {t(open ? "Свернуть практику" : "Сделки и заметки класса")}
        </button> : <Link className="inline-block text-accent underline" href="/obuchenie#classes">{t("Перейти к практике")}</Link>}
        {open && <Practice room={room.id} />}
      </article>;
    })}
  </section>;
}

const endpoint = "/api/classes/practice";

function Practice({ room }: { room: string }) {
  const { t, language } = useLanguage();
  const router = useRouter();
  const [state, setState] = useState<ClassPracticeState>();
  const [page, setPage] = useState(1);
  const [symbol, setSymbol] = useState("BTC");
  const [quantity, setQuantity] = useState("");
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const attempt = useRef<{ key: string; id: string } | null>(null);
  const pending = useRef(false);
  const revision = useRef(0);

  const load = useCallback(async (next: number) => {
    const version = ++revision.current;
    setBusy(true);
    setError("");
    try {
      const data = await staffRequest(endpoint + "?" + new URLSearchParams({ room, page: String(next) }));
      if (revision.current !== version) return;
      setPage(next);
      setState(data);
    } catch (e) {
      if (revision.current === version) setError(e instanceof Error ? e.message : "Не удалось выполнить запрос.");
    } finally { if (revision.current === version) setBusy(false); }
  }, [room]);
  useEffect(() => {
    void load(1);
  }, [load]);

  const quote = state?.quotes.find(item => item.symbol === symbol);
  const fresh = quote && freshQuote(quote);
  const valid = validStorageQuantity(quantity);
  const cost = fresh && valid ? settlementUsd(quantity, Number(quote.price_usd), true) : null;
  const warning = !fresh ? "Обновите цены перед сделкой." : !quantity ? "" :
    !valid ? "Введите количество больше нуля. До 12 цифр до и после запятой." :
    cost === 0 ? "Минимальная сумма — $0.01." :
    cost !== null && state && cost > state.available ? "Недостаточно средств для покупки." : "";

  async function trade(action: "buy" | "sell" | "close", id?: string) {
    if (busy || pending.current || (!id && (!cost || warning))) return;
    pending.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const key = [action, symbol, quantity].join(":");
      if (attempt.current?.key !== key) attempt.current = { key, id: crypto.randomUUID() };
      const data = await staffRequest(endpoint, "POST", id ? { action, trade: id, room } :
        { room, action, symbol, quantity, request_id: attempt.current.id });
      setState(data);
      setPage(1);
      setQuantity("");
      setNotice(id ? "Позиция закрыта." : "Позиция открыта.");
      attempt.current = null;
      router.refresh();
    } catch (e) { setError(e instanceof Error ? e.message : "Не удалось выполнить запрос."); }
    finally { pending.current = false; setBusy(false); }
  }

  return <div className="space-y-3 border-t border-ink/15 pt-3">
    <div className="flex flex-wrap items-end gap-3">
      <label>{t("Торговая валюта")}<select className="class-input" disabled={busy} value={symbol}
        onChange={e => { setSymbol(e.target.value); setQuantity(""); setNotice(""); setError(""); }}>
        {storageAssets.map(asset => <option key={asset.symbol} value={asset.symbol}>{asset.symbol}/USD</option>)}
      </select></label>
      <button className="min-h-11 text-accent underline" disabled={busy} onClick={() => void load(page)}>{t("Обновить цены")}</button>
    </div>
    {busy && <p role="status">{t("Загрузка…")}</p>}
    {error && <p role="alert" className="text-coral-deep">{t(error)}</p>}
    {state && <>
      <p className="text-sm tabular-nums">{symbol}/USD · {fresh ? formatSpotUsd(Number(quote.price_usd), language) : "—"}
        {quote?.quoted_at && <> · {new Date(quote.quoted_at).toLocaleString(language)} · CoinGecko</>}</p>
      <p className="text-sm text-muted">{t("Buy открывает лонг, Sell открывает шорт. Вся стоимость позиции резервируется до закрытия. Убыток ограничен резервом. Комиссий нет.")}</p>
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-0">{t("Количество")} · {symbol}<input inputMode="decimal" className="class-input" maxLength={25}
          disabled={busy} value={quantity} onChange={e => { setQuantity(e.target.value.replace(",", ".")); setNotice(""); setError(""); }} /></label>
        <button className="class-button" disabled={busy || !cost || !!warning} onClick={() => void trade("buy")}>Buy</button>
        <button className="class-button" disabled={busy || !cost || !!warning} onClick={() => void trade("sell")}>Sell</button>
      </div>
      {!busy && warning && <p role="alert" className="text-sm text-coral-deep">{t(warning)}</p>}
      {!warning && !!cost && <p>{t("Резерв")}: ≈ {formatMoney(cost, language)}</p>}
      {notice && <p role="status" className="font-semibold">{t(notice)}</p>}
      <h4 className="font-semibold">{t("Журнал сделок")}</h4>
      {!state.count && <p>{t("Сделок пока нет")}</p>}
      {state.positions.map(position => <div key={position.id} className="space-y-2 rounded-md bg-white p-3 text-sm">
        <strong>{position.side.toUpperCase()} · {position.quantity} {position.asset_symbol}</strong> · {new Date(position.created_at).toLocaleString(language)}
        <p>{t("Вход")}: {formatSpotUsd(position.entry_price, language)} · {position.exit_price === null ?
          <>{t("Резерв")}: {formatMoney(position.collateral, language)}</> :
          <>{t("Выход")}: {formatSpotUsd(position.exit_price, language)} · {t("Результат")}: {formatSignedMoney(Number(position.realized_pnl), language)}</>}</p>
        {position.note && <p className="whitespace-pre-wrap break-words border-l-2 border-accent pl-3"><strong>{t("Заметка преподавателя")}</strong> · {position.note}</p>}
        {!position.closed_at && <button className="class-button" disabled={busy} onClick={() => void trade("close", position.id)}>{t("Закрыть")}</button>}
      </div>)}
      {state.count > 10 && <div className="flex gap-4">
        <button disabled={busy || page === 1} onClick={() => void load(page - 1)}>{t("Назад")}</button>
        {page} / {Math.ceil(state.count / 10)}
        <button disabled={busy || page * 10 >= state.count} onClick={() => void load(page + 1)}>{t("Далее")}</button>
      </div>}
    </>}
  </div>;
}
