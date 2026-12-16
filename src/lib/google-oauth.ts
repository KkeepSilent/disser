import { timingSafeEqual } from "node:crypto";

export const GOOGLE_FLOW_COOKIE = "trademind_google_flow";
export const GOOGLE_FLOW_SECONDS = 600;
export const GOOGLE_STORAGE_KEY = "trademind-google";
export const GOOGLE_VERIFIER_KEY = `${GOOGLE_STORAGE_KEY}-code-verifier`;
export type GoogleFlow = { state: string; verifier: string; issuedAt: number };

export function encodeGoogleFlow(flow: GoogleFlow) {
  return Buffer.from(JSON.stringify(flow)).toString("base64url");
}

export function readGoogleFlow(value: string | undefined, state: string | null, now = Date.now()): GoogleFlow | null {
  if (!value || value.length > 2048 || !state || !/^[a-f0-9]{64}$/.test(state)) return null;
  try {
    const flow = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!/^[a-f0-9]{64}$/.test(flow.state) || typeof flow.verifier !== "string" || flow.verifier.length > 512 || !Number.isFinite(flow.issuedAt)) return null;
    const verifier = JSON.parse(flow.verifier);
    if (typeof verifier !== "string" || !/^[A-Za-z0-9._~-]{43,128}$/.test(verifier)) return null;
    if (now < flow.issuedAt || now - flow.issuedAt > GOOGLE_FLOW_SECONDS * 1000) return null;
    return timingSafeEqual(Buffer.from(state), Buffer.from(flow.state)) ? flow : null;
  } catch { return null; }
}
