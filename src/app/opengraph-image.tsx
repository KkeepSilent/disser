import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
export default function OpenGraphImage() {
  return new ImageResponse(<div style={{ display: "flex", flexDirection: "column", justifyContent: "center", background: "#fafaf0", width: "100%", height: "100%", padding: 80, color: "#1f2937" }}><div style={{ fontSize: 64 }}>TradeMind Education</div><div style={{ fontSize: 32, color: "#68705c", marginTop: 32 }}>Learn. Practise. Review your risk.</div><div style={{ fontSize: 24, color: "#b45309", marginTop: 64 }}>Virtual trading · Educational simulator</div></div>, size);
}
