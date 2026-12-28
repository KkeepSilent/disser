import type { TradeSide } from "./types";

export type ScenarioOrder = {
  request_id: string;
  scenario_id: string;
  session_id: string;
  lesson_id: string | null;
  entry_reason: string;
  side: TradeSide;
  quantity: number;
  stop_loss: number | null;
  expected_price: number;
};

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function scenarioOrderStorageKey(userId: string): string {
  return `marketlab:pending-scenario-order:${userId}`;
}

/** Keep all original values, including the original quote and session ID. */
export function parsePendingScenarioOrder(value: string | null): ScenarioOrder | null {
  if (!value) return null;
  try {
    const order = JSON.parse(value) as ScenarioOrder;
    if (!order || typeof order !== "object" || typeof order.request_id !== "string" || !uuid.test(order.request_id)
      || typeof order.session_id !== "string" || !uuid.test(order.session_id)
      || typeof order.scenario_id !== "string" || !order.scenario_id
      || (order.lesson_id !== null && (typeof order.lesson_id !== "string" || !uuid.test(order.lesson_id)))
      || typeof order.entry_reason !== "string" || order.entry_reason.length > 1000
      || (order.side !== "buy" && order.side !== "sell")
      || !Number.isFinite(order.quantity) || order.quantity < .01 || order.quantity > 1e9
      || !Number.isFinite(order.expected_price) || order.expected_price <= 0
      || (order.stop_loss !== null && (!Number.isFinite(order.stop_loss) || order.stop_loss <= 0))) return null;
    return {
      request_id: order.request_id, scenario_id: order.scenario_id, session_id: order.session_id,
      lesson_id: order.lesson_id, entry_reason: order.entry_reason, side: order.side,
      quantity: order.quantity, stop_loss: order.stop_loss, expected_price: order.expected_price
    };
  } catch { return null; }
}

export function isScenarioOrderReceipt(value: unknown, requestId: string): value is { request_id: string; trade_id: string; replayed: boolean } {
  if (!value || typeof value !== "object") return false;
  const receipt = value as Record<string, unknown>;
  return receipt.request_id === requestId && typeof receipt.trade_id === "string" && uuid.test(receipt.trade_id)
    && typeof receipt.replayed === "boolean";
}

/** Only an explicit application-level rejection settles uncertainty; timeouts,
 * malformed responses, rate limits and possible server-side failures keep the key. */
export function isDefinitiveScenarioOrderRejection(status: number, value: unknown): boolean {
  return [400, 403, 409].includes(status) && value !== null && typeof value === "object"
    && typeof (value as Record<string, unknown>).error === "string";
}
