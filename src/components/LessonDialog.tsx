"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { LanguageToggle } from "@/components/LanguageToggle";
import { useLanguage } from "@/components/LanguageProvider";

export function LessonDialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const element = dialog.current;
    const trigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const overflow = document.body.style.overflow;
    element?.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      element?.close();
      document.body.style.overflow = overflow;
      trigger?.focus({ preventScroll: true });
    };
  }, []);

  return <dialog ref={dialog} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => {
      if (event.target !== event.currentTarget) return;
      const bounds = event.currentTarget.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) onClose();
    }}
    className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-4xl overflow-y-auto overscroll-contain rounded-xl border-0 bg-white p-0 text-ink shadow-xl backdrop:bg-ink/30">
    <header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-olive/15 bg-[#fffef7] px-4 py-3 sm:px-6">
      <h3 id={titleId} className="min-w-0 text-lg font-bold">{title}</h3>
      <div className="flex shrink-0 items-center gap-2"><LanguageToggle /><button type="button" onClick={onClose} aria-label={t("Закрыть урок")} className="inline-flex h-11 w-11 items-center justify-center rounded-md border border-ink/15 hover:bg-paper"><X size={20} aria-hidden="true" /></button></div>
    </header>
    <div className="notebook-sheet notebook-lesson space-y-4 text-sm leading-6">{children}</div>
  </dialog>;
}
