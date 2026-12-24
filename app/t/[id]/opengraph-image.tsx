import { ImageResponse } from "next/og";
import { getReport } from "@/lib/reports";
import type { StoredMetrics } from "@/lib/view";
import { checkFacts, joinList } from "@/app/agency/outreach";

// Neutral on purpose: the same image is the link card for white-label (agency) checks.
export const alt = "Who AI recommends instead: AI visibility check";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

type WhiteLabel = { agencyName?: string; primaryColor?: string } | null;

/**
 * Share card for a check: brand, score, and who AI recommends instead.
 * Keyed by the unguessable report id; shown only for completed checks. White-label reports get the agency's card
 * (their name and colour, the same measured numbers) with nothing from WhyThem: prospects see it when an agency
 * pastes the link into LinkedIn or an email. The report page's metadata points /r and /p white-label links here too.
 */
export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const r = await getReport(id);
  const m = r?.status === "complete" ? (r.metrics as StoredMetrics | null) : null;
  const wl = (r?.whiteLabel as WhiteLabel) ?? null;
  if (wl) return agencyCard(m, wl, r?.score ?? 0, r?.domain ?? "");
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

const HEX = /^#[0-9a-f]{6}$/i;

/** White-label card: the agency's name and colour, the measured numbers, no WhyThem. */
function agencyCard(m: StoredMetrics | null, wl: NonNullable<WhiteLabel>, score: number, domain: string) {
  const color = wl.primaryColor && HEX.test(wl.primaryColor) ? wl.primaryColor : "#334155";
  const agency = (wl.agencyName?.trim() || "").slice(0, 40);
  const f = checkFacts(m, domain);
  const total = f?.answers ?? 0;
  const rows = f
    ? [{ name: f.brand, n: f.mentioned, me: true }, ...(m!.brands.filter((b) => !b.isTarget).slice(0, 3).map((b) => ({ name: b.name, n: Math.round(b.mentionRate * total), me: false })))].sort(
        (a, b) => b.n - a.n,
      )
    : [];
  const headline = !f
    ? `AI visibility report for ${domain}`
    : f.mentioned === 0
      ? `AI didn't mention ${f.brand} in ${f.answers} answers.`
      : `AI mentioned ${f.brand} in ${f.mentioned} of ${f.answers} answers.`;
  const sub = f ? `${f.questions} buyer questions on ${joinList(f.engines)}. How often each brand came up:` : "";
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#ffffff", fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", height: 14, background: color }} />
        <div style={{ display: "flex", flexDirection: "column", flex: 1, padding: "44px 72px 48px" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
              {agency && (
                <div style={{ width: 44, height: 44, borderRadius: 10, background: color, color: "white", display: "flex", alignItems: "center", justifyContent: "center", fontSize: 22, fontWeight: 700 }}>
                  {agency.charAt(0).toUpperCase()}
                </div>
              )}
              <div style={{ fontSize: 28, fontWeight: 700, color: "#14161a" }}>{agency ? `Prepared by ${agency}` : "AI visibility report"}</div>
            </div>
            {f && <div style={{ fontSize: 22, color: "#5b616b" }}>{`AI Visibility Score ${score}/100`}</div>}
          </div>
          <div style={{ fontSize: 56, fontWeight: 700, color: "#14161a", letterSpacing: -1.5, lineHeight: 1.08, marginTop: 40 }}>{headline}</div>
          {sub && <div style={{ fontSize: 26, color: "#5b616b", marginTop: 14 }}>{sub}</div>}
          <div style={{ display: "flex", flexDirection: "column", gap: 16, marginTop: 28 }}>
            {rows.map((x) => (
              <div key={x.name} style={{ display: "flex", alignItems: "center", gap: 20 }}>
                <div style={{ width: 330, fontSize: 28, fontWeight: x.me ? 700 : 500, color: "#14161a", overflow: "hidden" }}>{x.name.slice(0, 26)}</div>
                <div style={{ display: "flex", width: 560, height: 18, borderRadius: 9, background: "#eef0f3" }}>
                  <div style={{ width: `${Math.max(2, total ? (x.n / total) * 100 : 0)}%`, height: 18, borderRadius: 9, background: x.me ? color : "#a8a29e" }} />
                </div>
                <div style={{ fontSize: 24, color: "#5b616b" }}>{`${x.n}/${total}`}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
