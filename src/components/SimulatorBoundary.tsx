"use client";

import { Component, type ReactNode } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { captureClientError } from "@/lib/sentry";

function Failure({ retry }: { retry: () => void }) {
  const { t } = useLanguage();
  return <section role="alert" className="panel rounded-lg p-6"><h2 className="text-xl font-semibold">{t("Не удалось показать симулятор")}</h2><p className="mt-2 text-muted">{t("Сделки и баланс сохранены в базе. Попробуйте загрузить блок ещё раз.")}</p><button type="button" className="mt-4 min-h-11 rounded-md bg-accent px-4 text-white" onClick={retry}>{t("Повторить")}</button></section>;
}

export class SimulatorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: Error) { captureClientError(error); }
  render() { return this.state.failed ? <Failure retry={() => this.setState({ failed: false })} /> : this.props.children; }
}
