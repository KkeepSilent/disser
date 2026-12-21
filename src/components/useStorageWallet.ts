"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { StorageState } from "@/lib/storage";

export function useStorageWallet() {
  const [state, setState] = useState<StorageState | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const writing = useRef(false);
  const revision = useRef(0);
  const channel = useRef<BroadcastChannel | null>(null);
  const load = useCallback(async () => {
    if (writing.current) return;
    const request = ++revision.current;
    try {
      const response = await fetch("/api/storage", { cache: "no-store", signal: AbortSignal.timeout(20000) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (request === revision.current) { setState(data); setError(""); }
    } catch (e) {
      if (request === revision.current) setError(e instanceof Error ? e.message : "Котировки недоступны");
    }
  }, []);
  useEffect(() => {
    void load();
    const visible = () => { if (!document.hidden) void load(); };
    const timer = setInterval(visible, 300000);
    if (typeof BroadcastChannel !== "undefined") {
      channel.current = new BroadcastChannel("trademind-wallet");
      channel.current.onmessage = visible;
    }
    document.addEventListener("visibilitychange", visible);
    return () => { clearInterval(timer); channel.current?.close(); channel.current = null; document.removeEventListener("visibilitychange", visible); };
  }, [load]);
  async function order(symbol: string, action: string, quantity: string, requestId: string) {
    if (writing.current) throw new Error("Подождите");
    writing.current = true;
    const request = ++revision.current;
    setBusy(true);
    try {
      const response = await fetch("/api/storage", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ symbol, action, quantity, request_id: requestId }),
        signal: AbortSignal.timeout(20000)
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error);
      if (request === revision.current) { setState(data); setError(""); }
      channel.current?.postMessage("updated");
    } finally { writing.current = false; setBusy(false); }
  }
  return { state, error, busy, load, order };
}
