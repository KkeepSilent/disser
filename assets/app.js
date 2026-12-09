// Минимальная клиентская связка. Вся логика и вся разметка формируются на сервере (Rust);
// здесь только опрос рынка раз в секунду, отправка действий и подстановка готовых HTML-фрагментов.
"use strict";

document.addEventListener("change", (event) => {
  const select = event.target.closest("select[data-autosubmit]");
  if (select) select.form.submit();
});

document.addEventListener("toggle", (event) => {
  const lesson = event.target;
  if (lesson.matches?.("details[data-progress]") && lesson.open && !lesson.dataset.read) {
    lesson.dataset.read = "1";
    fetch(lesson.dataset.progress, { method: "POST" }).catch(() => {});
  }
}, true);

const root = document.getElementById("simulator");
if (root) {
  const $ = (id) => document.getElementById(id);
  const form = $("trade-form");
  const quantity = $("quantity");
  const stop = $("stop");
  const message = $("message");
  const sim = { scenario: root.dataset.scenario, session: "", page: 1, price: 0, balance: 0, edited: false, busy: false, inFlight: false, completed: false };

  quantity.addEventListener("input", () => { sim.edited = true; refreshButtons(); });
  stop.addEventListener("input", refreshButtons);

  function show(text, kind) {
    message.textContent = text || "";
    message.className = text ? kind : "";
  }

  function refreshButtons() {
    const q = Number(quantity.value);
    const s = stop.value.trim() === "" ? null : Number(stop.value);
    const ready = sim.session && !sim.busy && !sim.completed && sim.price > 0;
    const qtyOk = quantity.value.trim() !== "" && Number.isFinite(q) && q >= 0.01 && q <= 1e9 && q * sim.price <= sim.balance;
    const stopOk = s === null || (Number.isFinite(s) && s > 0);
    form.querySelector('[value="buy"]').disabled = !(ready && qtyOk && stopOk && (s === null || s < sim.price));
    form.querySelector('[value="sell"]').disabled = !(ready && qtyOk && stopOk && (s === null || s > sim.price));
  }

  function apply(data) {
    sim.session = data.session_id;
    sim.price = data.current_price;
    sim.balance = data.balance;
    sim.completed = data.completed;
    $("chart").innerHTML = data.html.chart;
    $("status").innerHTML = data.html.status;
    $("journal").innerHTML = data.html.journal;
    $("stop-examples").textContent = data.stop_examples;
    const header = $("header-balance");
    if (header) header.textContent = data.balance_text;
    if (!sim.edited && data.default_quantity) quantity.value = String(data.default_quantity);
    const scroll = $("chart").querySelector(".chart-scroll");
    if (scroll && sim.follow !== false) scroll.scrollLeft = scroll.scrollWidth;
    scroll?.addEventListener("scroll", () => { sim.follow = scroll.scrollWidth - scroll.scrollLeft - scroll.clientWidth < 30; });
    if (data.mentor_html) {
      const mentor = $("mentor");
      mentor.querySelector(".dashed")?.remove();
      mentor.insertAdjacentHTML("afterbegin", data.mentor_html);
      [...mentor.children].slice(12).forEach((node) => node.remove());
    }
    refreshButtons();
  }

  async function call(action, extra = {}) {
    const mutating = action !== "get";
    if (mutating) { if (sim.busy) return; sim.busy = true; refreshButtons(); show(""); }
    else if (sim.inFlight || sim.busy) return;
    sim.inFlight = !mutating;
    try {
      const response = await fetch("/ui/simulator", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({ action, scenario_id: sim.scenario, session_id: sim.session || undefined, page: sim.page, ...extra })
      });
      if (response.status === 401) { window.location.replace("/login"); return; }
      const data = await response.json();
      if (!response.ok) {
        if (data.needs_initialization) sim.session = "";
        throw new Error(data.error);
      }
      apply(data);
      if (data.notice) show(data.notice, "notice");
      else if (!mutating && message.className === "alert offline") show("");
    } catch (error) {
      show(error?.message || "—", mutating ? "alert" : "alert offline");
    } finally {
      if (mutating) sim.busy = false; else sim.inFlight = false;
      refreshButtons();
    }
  }

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const side = event.submitter?.value;
    if (side !== "buy" && side !== "sell") return;
    void call(side, {
      quantity: Number(quantity.value),
      stop_loss: stop.value.trim() === "" ? null : Number(stop.value),
      expected_price: sim.price
    }).then(() => { sim.page = 1; });
  });

  root.addEventListener("click", (event) => {
    const button = event.target.closest("button");
    if (!button || button.disabled) return;
    if (button.dataset.close) void call("close", { trade_id: button.dataset.close });
    else if (button.dataset.page) { sim.page = Number(button.dataset.page); void call("get"); }
    else if (button.dataset.action === "restart") {
      void call("restart").then(() => { stop.value = ""; sim.edited = false; });
    } else if (button.dataset.action) void call(button.dataset.action);
  });

  root.addEventListener("change", (event) => {
    if (event.target.matches('select[data-action="speed"]')) void call("speed", { candle_ticks: Number(event.target.value) });
  });

  void call("get");
  setInterval(() => void call("get"), 1000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") void call("get"); });
}
