import { ImageResponse } from "next/og";

export const alt = "WhyThem: see who ChatGPT recommends instead of you. Bars show competitors mentioned in more AI answers than you.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OgImage() {
  const rows: [string, number, boolean][] = [
    ["Competitor A", 82, false],
    ["Competitor B", 64, false],
    ["You", 18, true],
  ];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#fbfaf8", padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ width: 52, height: 52, borderRadius: 12, background: "#14161a", color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 700 }}>W?</div>
          <div style={{ fontSize: 32, fontWeight: 700, color: "#14161a" }}>WhyThem</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 68, fontWeight: 700, color: "#14161a", lineHeight: 1.05, letterSpacing: -2 }}>See who ChatGPT recommends</div>
          <div style={{ fontSize: 68, fontWeight: 700, color: "#0f766e", lineHeight: 1.05, letterSpacing: -2 }}>instead of you.</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {rows.map(([name, v, me]) => (
            <div key={name} style={{ display: "flex", alignItems: "center", gap: 20 }}>
              <div style={{ width: 220, fontSize: 26, color: "#14161a", fontWeight: me ? 700 : 500 }}>{name}</div>
              <div style={{ display: "flex", width: 760, height: 18, borderRadius: 9, background: "#ebe8e3" }}>
                <div style={{ width: `${v}%`, height: 18, borderRadius: 9, background: me ? "#0f766e" : "#a8a29e" }} />
              </div>
              <div style={{ fontSize: 24, color: "#5b616b" }}>{`${v}%`}</div>
            </div>
          ))}
        </div>
        <div style={{ fontSize: 24, color: "#5b616b" }}>ChatGPT · Gemini · Perplexity · Claude · Google AI Overviews — free check in 60 seconds</div>
      </div>
    ),
    size,
  );
}
