import { ImageResponse } from "next/og";
import { getReport } from "@/lib/reports";
import type { StoredMetrics } from "@/lib/view";

export const alt = "Who AI recommends instead: a WhyThem free check";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/**
 * Share card for a free check: brand, score, and who AI recommends instead.
 * Keyed by the unguessable report id; shown only for completed, non-white-label checks.
 */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getReport(id);
  const m = r?.status === "complete" && !r.whiteLabel ? (r.metrics as StoredMetrics | null) : null;
  const brand = m?.site.brandName ?? "Your company";
  const total = m?.overall.answersTotal ?? 0;
  const rows = m
    ? [...m.brands.filter((b) => !b.isTarget).slice(0, 3), ...m.brands.filter((b) => b.isTarget)]
        .sort((a, b) => b.mentionRate - a.mentionRate)
        .map((b) => ({ name: b.isTarget ? `${brand} (you)` : b.name, n: Math.round(b.mentionRate * total), p: b.mentionRate, me: !!b.isTarget }))
    : [];
  const mine = rows.find((x) => x.me);
  const headline = !m
    ? "See who AI recommends instead of you."
    : mine && mine.n === 0
      ? `AI didn't mention ${brand} once.`
      : `AI mentioned ${brand} in ${mine?.n ?? 0} of ${total} answers.`;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#fbfaf8", padding: "56px 72px", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <div style={{ width: 44, height: 44, borderRadius: 10, background: "#14161a", color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 20, fontWeight: 700 }}>W?</div>
            <div style={{ fontSize: 28, fontWeight: 700, color: "#14161a" }}>WhyThem</div>
          </div>
          {m && <div style={{ fontSize: 22, color: "#5b616b" }}>{`AI Visibility Score ${r!.score ?? 0}/100`}</div>}
        </div>
        <div style={{ fontSize: 58, fontWeight: 700, color: "#14161a", letterSpacing: -1.5, lineHeight: 1.08, marginTop: 40 }}>{headline}</div>
        <div style={{ fontSize: 26, color: "#5b616b", marginTop: 14 }}>{m ? "Who ChatGPT & Perplexity recommended instead:" : "Free check in 60 seconds."}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 30 }}>
          {rows.map((x) => (
            <div key={x.name} style={{ display: "flex", alignItems: "center", gap: 20 }}>
              <div style={{ width: 330, fontSize: 28, fontWeight: x.me ? 700 : 500, color: "#14161a", overflow: "hidden" }}>{x.name.slice(0, 26)}</div>
              <div style={{ display: "flex", width: 560, height: 18, borderRadius: 9, background: "#ebe8e3" }}>
                <div style={{ width: `${Math.max(2, x.p * 100)}%`, height: 18, borderRadius: 9, background: x.me ? "#0f766e" : "#a8a29e" }} />
              </div>
              <div style={{ fontSize: 24, color: "#5b616b" }}>{`${x.n}/${total}`}</div>
            </div>
          ))}
        </div>
        <div style={{ marginTop: "auto", fontSize: 24, color: "#0f766e", fontWeight: 600 }}>Check yours free at whythem.dev</div>
      </div>
    ),
    size,
  );
}
