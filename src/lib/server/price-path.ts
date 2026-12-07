import "server-only";
import { createHmac, randomBytes } from "node:crypto";
import type { Scenario } from "@/lib/types";

type PriceOptions = {
  seed: string;
  startPrice: number;
  drift: number;
  volatility: number;
  totalTicks: number;
  eventProfile?: Scenario["eventProfile"];
};

function noise(seed: string, stream: string, index: number) {
  return createHmac("sha256", seed).update(`${stream}:${index}`).digest().readUInt32BE(0) / 0x100000000;
}

export function generatePricePath(options: PriceOptions): number[] {
  const { seed, startPrice, drift, volatility, totalTicks, eventProfile } = options;
  if (!seed || !Number.isFinite(startPrice) || startPrice <= 0 || !Number.isFinite(drift)
    || !Number.isFinite(volatility) || volatility < 0 || volatility > 0.1
    || Math.abs(drift) > 0.1 || !Number.isInteger(totalTicks) || totalTicks < 2 || totalTicks > 1800) {
    throw new Error("Некорректные параметры генератора рынка.");
  }
  const path = [startPrice];
  let impulse = 0;
  for (let index = 1; index < totalTicks; index++) {
    let event = 0;
    if (eventProfile) {
      event = -impulse * eventProfile.reversion;
      impulse += event;
      if (noise(seed, "event", index) < eventProfile.probability) {
        const jump = (noise(seed, "direction", index) * 2 - 1) * eventProfile.amplitude;
        impulse += jump;
        event += jump;
      }
    }
    const change = drift + (noise(seed, "price", index) * 2 - 1) * volatility + event;
    const price = Math.max(startPrice * 0.1, Math.min(startPrice * 10, path[index - 1] * (1 + change)));
    path.push(Math.round(price * 1e6) / 1e6);
  }
  return path;
}

export function generateMarketPath(scenario: Scenario) {
  const seed = randomBytes(32).toString("hex");
  return {
    prices: generatePricePath({ ...scenario, seed, totalTicks: 1800 }),
    volumes: Array.from({ length: 1800 }, (_, index) =>
      Math.round(scenario.baseVolume * (0.25 + noise(seed, "volume", index) * 1.5) * 1e4) / 1e4)
  };
}
