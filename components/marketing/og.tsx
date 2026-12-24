import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/*
 * Shared Open Graph card for marketing pages. Fonts are registered explicitly (next/og only bundles Geist Regular,
 * so without them every "bold" renders regular). Read once at module scope; the images are prerendered at build.
 */

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_INDEPENDENCE = "Independent tool. Not affiliated with any AI provider.";

const FONTS_DIR = join(process.cwd(), "lib/pdf/fonts");
const regular = readFile(join(FONTS_DIR, "Geist-Regular.ttf"));
const semibold = readFile(join(FONTS_DIR, "Geist-SemiBold.ttf"));

export async function ogFonts() {
  return [
    { name: "Geist", data: await regular, weight: 400 as const, style: "normal" as const },
    { name: "Geist", data: await semibold, weight: 600 as const, style: "normal" as const },
  ];
}

export const C = { ink: "#14161a", muted: "#5b616b", accent: "#0f766e", bg: "#fbfaf8", line: "#e7e5e4", bar: "#ebe8e3", barOther: "#a8a29e" };

export function OgLogo() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
      <div style={{ width: 52, height: 52, borderRadius: 12, background: C.ink, color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 24, fontWeight: 600 }}>
        W?
      </div>
      <div style={{ fontSize: 32, fontWeight: 600, color: C.ink }}>WhyThem</div>
    </div>
  );
}

/** Bottom line on every card: what to do next, plus the independence line (engines are named on these cards). */
export function OgFooter({ cta }: { cta: string }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", borderTop: `2px solid ${C.line}`, paddingTop: 22 }}>
      <div style={{ fontSize: 24, color: C.ink, fontWeight: 600 }}>{cta}</div>
      <div style={{ fontSize: 18, color: C.muted }}>{OG_INDEPENDENCE}</div>
    </div>
  );
}

/** A page card: kicker, a two-part headline (second part in the accent colour), up to three plain-text points. */
export async function ogCard({ kicker, title, accent, points = [], cta = "whythem.dev" }: { kicker: string; title: string; accent?: string; points?: string[]; cta?: string }) {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: C.bg, padding: "64px 72px 56px", fontFamily: "Geist" }}>
        <OgLogo />
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ fontSize: 26, color: C.accent, fontWeight: 600, marginBottom: 18 }}>{kicker}</div>
          <div style={{ display: "flex", flexDirection: "column", fontSize: 62, fontWeight: 600, color: C.ink, lineHeight: 1.08, letterSpacing: -1.5 }}>
            <span>{title}</span>
            {accent ? <span style={{ color: C.accent }}>{accent}</span> : null}
          </div>
          {points.length > 0 && (
            <div style={{ display: "flex", gap: 14, marginTop: 30, flexWrap: "wrap" }}>
              {points.map((p) => (
                <div key={p} style={{ display: "flex", fontSize: 22, color: C.ink, border: `2px solid ${C.line}`, background: "white", borderRadius: 999, padding: "8px 18px" }}>
                  {p}
                </div>
              ))}
            </div>
          )}
        </div>
        <OgFooter cta={cta} />
      </div>
    ),
    { ...OG_SIZE, fonts: await ogFonts() },
  );
}
