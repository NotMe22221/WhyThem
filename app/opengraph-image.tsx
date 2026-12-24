import { ImageResponse } from "next/og";
import { C, OG_SIZE, OgFooter, OgLogo, ogFonts } from "@/components/marketing/og";

export const alt = "WhyThem: see who ChatGPT recommends instead of you. Bars show competitors mentioned in more AI answers than you.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function OgImage() {
  const rows: [string, number, boolean][] = [
    ["Competitor A", 82, false],
    ["Competitor B", 64, false],
    ["You", 18, true],
  ];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.bg, padding: "64px 72px 56px", fontFamily: "Geist" }}>
        <OgLogo />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 68, fontWeight: 600, color: C.ink, lineHeight: 1.05, letterSpacing: -2 }}>See who ChatGPT recommends</div>
          <div style={{ fontSize: 68, fontWeight: 600, color: C.accent, lineHeight: 1.05, letterSpacing: -2 }}>instead of you.</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {rows.map(([name, v, me]) => (
            <div key={name} style={{ display: "flex", alignItems: "center", gap: 20 }}>
              {/* flexShrink 0 keeps every bar starting at the same x, whatever the label. */}
              <div style={{ width: 220, flexShrink: 0, fontSize: 26, color: C.ink, fontWeight: me ? 600 : 400 }}>{name}</div>
              <div style={{ display: "flex", width: 760, flexShrink: 0, height: 18, borderRadius: 9, background: C.bar }}>
                <div style={{ width: `${v}%`, height: 18, borderRadius: 9, background: me ? C.accent : C.barOther }} />
              </div>
              <div style={{ fontSize: 24, color: C.muted }}>{`${v}%`}</div>
            </div>
          ))}
        </div>
        <OgFooter cta="Free check in 60 seconds at whythem.dev" />
      </div>
    ),
    { ...size, fonts: await ogFonts() },
  );
}
