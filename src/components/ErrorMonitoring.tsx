"use client";
import { useEffect } from "react";
import { captureClientError } from "@/lib/sentry";

export function ErrorMonitoring({ enabled }: { enabled: boolean }) {
  useEffect(() => {
    if (!enabled) return;
    const onError = (event: ErrorEvent) => captureClientError(event.error ?? event.message);
    const onRejection = (event: PromiseRejectionEvent) => captureClientError(event.reason);
    window.addEventListener("error", onError); window.addEventListener("unhandledrejection", onRejection);
    return () => { window.removeEventListener("error", onError); window.removeEventListener("unhandledrejection", onRejection); };
  }, [enabled]);
  return null;
}
