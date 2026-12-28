import "server-only";
import path from "node:path";
import { Children } from "react";
import { Document, Font, Image, Link, Page, StyleSheet, Svg, Circle, Path, Text, View, renderToBuffer } from "@react-pdf/renderer";
import type { ViewReport } from "@/lib/view";
import { pct } from "@/lib/view";
import { EVIDENCE } from "@/lib/analysis/recommendations";
import { SOURCE_LABELS, type SourceType } from "@/lib/domains";
import { SCORE_WEIGHTS } from "@/lib/analysis/scoring";
import { ENGINE_LABELS, type EngineId } from "@/lib/engines/types";
import { safeFetch } from "@/lib/http";
import { fullReportLabel } from "@/lib/plan-free";
import { changesCopy, compareRuns, type Change } from "@/lib/compare";
import { startHere, type StartAction } from "@/lib/start-here";
import { brandedSentence, engineName, engineShortName, factCheckCopy, headlineNumbers, headlineSentence, pts, reportExtras, scoreParts, sortEngines, type AnswerStats, engineCountLabel } from "@/lib/report-numbers";

/* A real, paper-first PDF of the report, built from the stored report data (no headless browser).
   Fonts are bundled (see next.config outputFileTracingIncludes), so it renders the same everywhere. */

const FONTS = path.join(process.cwd(), "lib/pdf/fonts");
let fontsReady = false;
function registerFonts() {
  if (fontsReady) return;
  Font.register({
    family: "Geist",
    fonts: [
      { src: path.join(FONTS, "Geist-Regular.ttf"), fontWeight: 400 },
      { src: path.join(FONTS, "Geist-SemiBold.ttf"), fontWeight: 600 },
    ],
  });
  Font.register({ family: "GeistMono", src: path.join(FONTS, "GeistMono-Medium.ttf") });
  Font.registerHyphenationCallback((word) => [word]); // no mid-word hyphens
  fontsReady = true;
}

const C = { ink: "#14161A", muted: "#6B6862", faint: "#8A877F", line: "#E4E0D7", soft: "#F6F5F1", track: "#EEEBE4", green: "#047857", amber: "#B45309", red: "#B91C1C" };

// Keep to characters the bundled font has (Latin, Greek, Cyrillic, punctuation, currency, arrows); drop emoji and the rest.
const clean = (s: unknown) =>
  String(s ?? "")
    .replace(/[\u2713\u2714]/g, "yes")
    .replace(/[\u2715\u2716\u2717]/g, "no")
    .replace(/[^\u0009\u000A\u000D\u0020-\u024F\u0370-\u03FF\u0400-\u04FF\u2000-\u206F\u20A0-\u20CF\u2100-\u214F\u2190-\u21FF]/g, "");
const label = engineName;
const short = engineShortName;
const fmtDate = (d: Date | string) => new Date(d).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
const scoreColor = (s: number) => (s >= 60 ? "#0F766E" : s >= 35 ? C.amber : C.red);

const s = StyleSheet.create({
  page: { fontFamily: "Geist", fontSize: 9, color: C.ink, paddingTop: 46, paddingBottom: 54, paddingHorizontal: 42 },
  // react-pdf resolves lineHeight against the fontSize on the same style (default 18pt), so the two always go together here.
  body: { fontSize: 9, lineHeight: 1.4 },
  header: { position: "absolute", top: 20, left: 42, right: 42, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: C.faint },
  footer: { position: "absolute", bottom: 24, left: 42, right: 42, flexDirection: "row", justifyContent: "space-between", fontSize: 7.5, color: C.faint, borderTopWidth: 0.5, borderTopColor: C.line, paddingTop: 6 },
  eyebrow: { fontSize: 7.5, fontWeight: 600, letterSpacing: 1.2, color: C.muted, textTransform: "uppercase" },
  h1: { fontSize: 30, fontWeight: 600, letterSpacing: -0.8, marginTop: 10, lineHeight: 1.1 },
  h2: { fontSize: 15, fontWeight: 600, letterSpacing: -0.3, marginTop: 2 },
  h3: { fontSize: 10.5, fontWeight: 600, marginTop: 10 },
  num: { fontFamily: "GeistMono", fontSize: 7.5, color: C.faint },
  muted: { fontSize: 9, color: C.muted, lineHeight: 1.4 },
  small: { fontSize: 7.5, color: C.muted, lineHeight: 1.35 },
  card: { borderWidth: 0.75, borderColor: C.line, borderRadius: 6, padding: 10 },
  row: { flexDirection: "row" },
  th: { fontSize: 7, color: C.muted, fontWeight: 600, paddingVertical: 4, paddingHorizontal: 4 },
  td: { fontSize: 7.8, paddingVertical: 4, paddingHorizontal: 4, lineHeight: 1.3 },
  trow: { flexDirection: "row", borderBottomWidth: 0.5, borderBottomColor: C.line, alignItems: "center" },
  chip: { fontSize: 7, backgroundColor: C.soft, borderRadius: 8, paddingHorizontal: 5, paddingVertical: 1.5, marginLeft: 5, color: C.muted },
  pre: { backgroundColor: C.soft, borderRadius: 5, padding: 8, fontSize: 8, lineHeight: 1.45, marginTop: 5 },
  link: { color: C.ink, textDecoration: "underline" },
});

function Bar({ value, max = 1, color, width }: { value: number; max?: number; color: string; width?: number }) {
  const w = max > 0 ? Math.max(2, Math.min(100, (value / max) * 100)) : 0;
  return (
    <View style={{ height: 4.5, backgroundColor: C.track, borderRadius: 3, width: width ?? "100%", flexGrow: width ? 0 : 1 }}>
      <View style={{ height: 4.5, borderRadius: 3, width: `${w}%`, backgroundColor: color }} />
    </View>
  );
}

/** The heading is glued to the section's first block (wrap={false}), so a heading never ends a page on its own.
    Pass glue={false} when the first block is long. */
function Section({ n, title, intro, children, glue = true }: { n: number; title: string; intro?: string; children: React.ReactNode; glue?: boolean }) {
  const kids = Children.toArray(children);
  const head = (
    <View style={{ marginBottom: 10 }}>
      <Text style={s.num}>{String(n).padStart(2, "0")}</Text>
      <Text style={s.h2}>{title}</Text>
      {intro ? <Text style={[s.muted, { marginTop: 3, maxWidth: 440 }]}>{clean(intro)}</Text> : null}
    </View>
  );
  return (
    <View style={{ marginTop: 22, paddingTop: 12, borderTopWidth: 0.75, borderTopColor: C.line }}>
      {/* minPresenceAhead: never leave a section title alone at the bottom of a page. */}
      <View wrap={false} minPresenceAhead={glue ? undefined : 60}>
        {head}
        {glue ? kids[0] : null}
      </View>
      {glue ? kids.slice(1) : kids}
    </View>
  );
}

function Cell({ k, n }: { k: number; n: number }) {
  if (n === 0) return <Text style={s.small}>-</Text>;
  const r = k / n;
  const bg = r === 0 ? "#F5F2EE" : r < 0.34 ? "#FDE7C7" : r < 0.67 ? "#BFE3D6" : "#5FB59C";
  return (
    <Text style={{ fontFamily: "GeistMono", fontSize: 7, backgroundColor: bg, borderRadius: 3, paddingVertical: 1.5, paddingHorizontal: 3, textAlign: "center" }}>
      {k}/{n}
    </Text>
  );
}

function StatusDot({ status, hygiene }: { status: string; hygiene?: boolean }) {
  const bg = status === "pass" ? "#059669" : status === "fail" ? (hygiene ? "#A8A29E" : "#DC2626") : "#D6D3D1";
  return (
    <Svg width={11} height={11} viewBox="0 0 12 12" style={{ marginTop: 1 }}>
      <Circle cx={6} cy={6} r={6} fill={bg} />
      {status === "pass" ? <Path d="M3.4 6.2l1.8 1.8 3.5-3.8" stroke="#fff" strokeWidth={1.4} fill="none" /> : status === "fail" ? <Path d="M4 4l4 4M8 4l-4 4" stroke="#fff" strokeWidth={1.3} /> : null}
    </Svg>
  );
}

export type PdfLinks = { report?: string; answers?: string; plan?: string };
export type PdfImage = { data: Buffer; format: "png" | "jpg" };

function ReportDoc({ r, links, previous, agencyLogo, stats }: { r: ViewReport; links: PdfLinks; previous?: ViewReport; agencyLogo?: PdfImage; stats?: AnswerStats | null }) {
  const m = r.metrics;
  const brand = clean(m.site.brandName);
  const engines = sortEngines(m.usableEngines);
  const allEngines = sortEngines(Object.keys(m.engines));
  const x = reportExtras(m);
  const h = headlineNumbers(m, stats);
  const lead = headlineSentence(h, m.site.brandName);
  const brandedLine = brandedSentence(h);
  const score = scoreParts(m);
  const unbranded = m.prompts.filter((p) => p.intent !== "branded");
  const branded = m.prompts.filter((p) => p.intent === "branded");
  // White-label PDFs go to the agency's client: never WhyThem's product names.
  const full = fullReportLabel(r.whiteLabel);
  const lockedIn = (what: string, plural = false) =>
    r.whiteLabel ? `${what}: available in the full audit. Ask ${clean(r.whiteLabel.agencyName || "your agency")}.` : `${what} ${plural ? "are" : "is"} included in the Pro Report.`;
  const rivals = m.brands.filter((b) => !b.isTarget);
  const me = m.brands.find((b) => b.isTarget);
  const maxSov = Math.max(...m.brands.map((b) => b.sov), 0.0001);
  const isPro = r.kind === "pro";
  const wl = r.whiteLabel;
  const accent = wl?.primaryColor ?? m.site.primaryColor ?? "#0F766E";
  const when = r.completedAt ?? r.createdAt;
  const siteRead = m.site.usedContextDev || m.site.pages.length > 0 || Number(m.site.urlInventory.total ?? 0) > 0;
  const outreach = isPro ? x.outreach : x.outreach.slice(0, 8);
  const by = wl?.agencyName ? clean(wl.agencyName) : "WhyThem";
  const title = `${brand}: AI visibility report`;

  return (
    <Document title={title} author={by} subject={`AI search visibility report for ${r.domain}`} creator={by} producer={by}>
      <Page size="A4" style={s.page}>
        <View style={s.header} fixed>
          <Text render={({ pageNumber }) => (pageNumber > 1 ? `${brand} · AI visibility report · ${fmtDate(when)}` : "")} />
          <Text render={({ pageNumber }) => (pageNumber > 1 ? by : "")} />
        </View>
        <View style={s.footer} fixed>
          <Text>{wl ? (wl.showPoweredBy ? `Prepared by ${by} · Powered by WhyThem` : `Prepared by ${by}`) : "WhyThem · whythem.dev"}</Text>
          <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} />
        </View>

        {/* Cover */}
        <View style={[s.row, { justifyContent: "space-between", alignItems: "center" }]}>
          <Text style={s.eyebrow}>{wl?.agencyName ? `Prepared by ${by}` : "AI search visibility report"}</Text>
          {/* eslint-disable-next-line jsx-a11y/alt-text -- react-pdf Image has no alt */}
          {agencyLogo ? <Image src={agencyLogo} style={{ height: 22, maxWidth: 110, objectFit: "contain" }} /> : null}
        </View>
        <Text style={s.h1}>{brand}</Text>
        <Text style={[s.muted, { marginTop: 4 }]}>
          {r.domain} · {clean(m.site.category)} · {fmtDate(when)}
        </Text>
        <Text style={[s.small, { marginTop: 2 }]}>
          {engineCountLabel(engines)} · {m.overall.promptsTotal} buyer questions · {m.overall.answersTotal} AI answers analysed{wl ? "" : ` · ${isPro ? "Pro Report" : "Snapshot"}`}
        </Text>
        {r.demo ? (
          <Text style={{ marginTop: 8, backgroundColor: "#FEF3C7", color: "#78350F", padding: 6, borderRadius: 4, fontSize: 8 }}>
            Demo data: engine answers in this report are synthetic. Don&apos;t share it as real results.
          </Text>
        ) : null}

        {/* Page 1: the verdict and its table, then Start here; the questions that moved follow, so they never push
            the Start here box onto page 2. */}
        {previous ? <ChangesBlock now={r} before={previous} /> : null}
        <StartHereBox actions={startHere(r, { planHref: links.plan })} links={links} />
        {previous ? <ChangesQuestions now={r} before={previous} /> : null}

        <Section n={1} title="Executive scorecard">
          <View style={[s.row, { gap: 10 }]} wrap={false}>
            <View style={[s.card, { width: 130, alignItems: "center", justifyContent: "center" }]}>
              <View style={{ width: 92, height: 92 }}>
                <Svg width={92} height={92} viewBox="0 0 100 100">
                  <Circle cx={50} cy={50} r={42} stroke="#EEE9E2" strokeWidth={8} fill="none" />
                  <Circle cx={50} cy={50} r={42} stroke={scoreColor(r.score)} strokeWidth={8} fill="none" strokeLinecap="round" strokeDasharray={`${(r.score / 100) * 2 * Math.PI * 42} ${2 * Math.PI * 42}`} transform="rotate(-90 50 50)" />
                </Svg>
                <View style={{ position: "absolute", top: 0, left: 0, width: 92, height: 92, alignItems: "center", justifyContent: "center" }}>
                  <Text style={{ fontSize: 24, fontWeight: 600 }}>{r.score}</Text>
                  <Text style={{ fontSize: 6.5, color: C.muted }}>out of 100</Text>
                </View>
              </View>
              <Text style={{ marginTop: 5, fontWeight: 600, color: scoreColor(r.score) }}>{clean(m.grade)}</Text>
              <Text style={s.small}>AI Visibility Score</Text>
            </View>
            <View style={[s.card, { flex: 1 }]}>
              {lead ? (
                <>
                  <Text style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.25 }}>{clean(lead)}</Text>
                  {brandedLine ? <Text style={[s.small, { marginTop: 3 }]}>{brandedLine}</Text> : null}
                  <Text style={[s.muted, { marginTop: 5 }]}>
                    {r.summary.headline ? <Text style={{ color: C.ink, fontWeight: 600 }}>{clean(r.summary.headline.replace(/\.?\s*$/, "."))} </Text> : null}
                    {clean(r.summary.summary)}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={{ fontSize: 12.5, fontWeight: 600, lineHeight: 1.25 }}>{clean(r.summary.headline)}</Text>
                  <Text style={[s.muted, { marginTop: 5 }]}>{clean(r.summary.summary)}</Text>
                </>
              )}
              <View style={[s.row, { gap: 6, marginTop: 9 }]}>
                {[
                  ["Mentioned in", pct(m.overall.mentionRate), `of AI answers (average of the per-engine rates). Raw: ${h.raw.mentioned} of ${h.raw.answers}.`],
                  ["Share of voice", pct(m.overall.sov), `vs ${clean(rivals[0]?.name ?? "leader")} ${pct(rivals[0]?.sov)}`],
                  h.unbranded && h.branded
                    ? ["Questions won", `${h.unbranded.won}/${h.unbranded.questions}`, `that don't name you. Plus ${h.branded.won} of ${h.branded.questions} that do.`]
                    : ["Questions won", `${m.overall.promptsWon}/${m.overall.promptsTotal}`, "most-mentioned brand"],
                ].map(([l, v, sub]) => (
                  <View key={l} style={{ flex: 1, backgroundColor: C.soft, borderRadius: 5, padding: 7 }}>
                    <Text style={s.small}>{l}</Text>
                    <Text style={{ fontSize: 15, fontWeight: 600, marginTop: 1 }}>{v}</Text>
                    <Text style={s.small}>{sub}</Text>
                  </View>
                ))}
              </View>
            </View>
          </View>

          <View style={[s.row, { flexWrap: "wrap", gap: 6, marginTop: 8 }]}>
            {allEngines.map((e) => {
              const em = m.engines[e];
              const ok = em.available && em.answers > 0;
              return (
                <View key={e} style={[s.card, { width: "32.3%", padding: 8 }]} wrap={false}>
                  <Text style={{ fontSize: 8, fontWeight: 600 }}>{label(e)}</Text>
                  {ok ? (
                    <>
                      <Text style={{ fontSize: 14, fontWeight: 600, marginTop: 2 }}>{pct(em.mentionRate)}</Text>
                      <Text style={s.small}>
                        mentioned in {Math.round(em.mentionRate * em.answers)} of {em.answers} answers · range {pct(em.ci[0])}-{pct(em.ci[1])}
                      </Text>
                    </>
                  ) : (
                    <Text style={[s.small, { marginTop: 3 }]}>{em.noResultCount > 0 && em.answers === 0 ? "No AI Overview shown for these questions." : "Temporarily unavailable."}</Text>
                  )}
                </View>
              );
            })}
          </View>

          <View style={[s.card, { marginTop: 8 }]} wrap={false}>
            <Text style={s.eyebrow}>How we got {r.score}</Text>
            <View style={[s.row, { flexWrap: "wrap", marginTop: 3 }]}>
              {score.parts.map((p) => (
                <View key={p.key} style={{ width: "20%", paddingRight: 6, marginTop: 3 }}>
                  <Text style={{ fontSize: 7.5, fontWeight: 600 }}>{p.label}</Text>
                  <Text style={{ fontSize: 10, fontWeight: 600, marginTop: 1 }}>
                    {pts(p.points)} <Text style={{ fontSize: 7, color: C.muted, fontWeight: 400 }}>of {p.max}</Text>
                  </Text>
                  <Text style={s.small}>{clean(p.detail)}</Text>
                </View>
              ))}
            </View>
            <Text style={[s.small, { marginTop: 4 }]}>Total {score.total} of 100 (rounded). Same formula and weights as in the Methodology section; engines weighted equally.</Text>
          </View>

          <View style={[s.row, { gap: 10, marginTop: 8 }]} wrap={false}>
            <View style={[s.card, { flex: 1 }]}>
              <Text style={s.eyebrow}>Share of AI answers mentioning each brand</Text>
              {[...rivals.slice(0, 3), ...(me ? [me] : [])]
                .sort((a, b) => b.mentionRate - a.mentionRate)
                .map((b) => (
                  <View key={b.key} style={[s.row, { alignItems: "center", marginTop: 6 }]}>
                    <Text style={{ width: 90, fontSize: 8, fontWeight: b.isTarget ? 600 : 400 }}>{b.isTarget ? `${brand} (you)` : clean(b.name)}</Text>
                    <Bar value={b.mentionRate} color={b.isTarget ? accent : "#A8A29E"} />
                    <Text style={{ width: 30, textAlign: "right", fontSize: 8, color: C.muted }}>{pct(b.mentionRate)}</Text>
                  </View>
                ))}
            </View>
            <View style={[s.card, { flex: 1 }]}>
              <Text style={s.eyebrow}>Your highest-impact fixes</Text>
              {r.fixes.slice(0, 3).map((f, i) => (
                <View key={f.id} style={[s.row, { marginTop: 6 }]}>
                  <Text style={[s.num, { width: 12 }]}>{i + 1}.</Text>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 8.5, fontWeight: 600 }}>{clean(f.title)}</Text>
                    <Text style={s.small}>
                      {f.impact} impact · {f.effort} effort
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>
        </Section>

        <Section n={2} title="What AI says about you" intro="Verbatim quotes from the answers. Where an engine never mentioned you, we show what it said instead.">
          {m.quotes.aboutYou.map((q, i) => (
            <View key={`a${i}`} style={[s.card, { marginBottom: 6 }]} wrap={false}>
              <Text style={s.small}>
                {label(q.engine)} · asked &ldquo;{clean(q.prompt)}&rdquo;
              </Text>
              <Text style={[s.body, { marginTop: 3 }]}>&ldquo;{clean(q.quote)}&rdquo;</Text>
              <Text style={[s.small, { marginTop: 3, color: q.sentiment >= 0.35 ? C.green : q.sentiment < -0.15 ? C.red : C.muted }]}>
                Tone: {q.sentiment >= 0.35 ? "positive" : q.sentiment < -0.15 ? "negative" : "neutral"}
              </Text>
            </View>
          ))}
          {m.quotes.insteadOfYou.map((q, i) => (
            <View key={`i${i}`} style={[s.card, { marginBottom: 6, borderStyle: "dashed" }]} wrap={false}>
              <Text style={s.small}>
                {label(q.engine)} never mentioned {brand}. Asked &ldquo;{clean(q.prompt)}&rdquo;, it said:
              </Text>
              <Text style={[s.body, { marginTop: 3 }]}>&ldquo;{clean(q.quote)}&rdquo;</Text>
            </View>
          ))}
          <Text style={s.h3}>Facts AI gets wrong</Text>
          {!isPro ? (
            <Text style={[s.muted, { marginTop: 3 }]}>{lockedIn("The fact-check of what AI says about you")}</Text>
          ) : x.factErrors.length ? (
            <View style={{ marginTop: 4 }}>
              <Text style={[s.small, { marginBottom: 3 }]}>{factCheckCopy(x.factErrors).intro}</Text>
              <View style={[s.trow, { borderBottomColor: C.ink, backgroundColor: "#FFFFFF" }]} minPresenceAhead={40} wrap={false} fixed>
                <Text style={[s.th, { flex: 1 }]}>What AI said</Text>
                <Text style={[s.th, { flex: 1 }]}>{factCheckCopy(x.factErrors).allQuoted ? "What your site says" : "What we found on your site"}</Text>
                <Text style={[s.th, { width: 60 }]}>Engine</Text>
              </View>
              {x.factErrors.map((f, i) => {
                const src = f.siteUrl ?? f.sourceUrl;
                return (
                  <View key={i} style={s.trow} wrap={false}>
                    <Text style={[s.td, { flex: 1 }]}>{clean(f.claim)}</Text>
                    <View style={[s.td, { flex: 1 }]}>
                      <Text>{f.siteQuote ? `“${clean(f.siteQuote)}”` : clean(f.truth)}</Text>
                      {src ? (
                        <Link src={src} style={[s.small, { color: C.muted }]}>
                          {clean(src.replace(/^https?:\/\/(www\.)?/, ""))}
                        </Link>
                      ) : null}
                    </View>
                    <Text style={[s.td, { width: 60, color: C.muted }]}>{short(f.engine)}</Text>
                  </View>
                );
              })}
            </View>
          ) : (
            <Text style={[s.muted, { marginTop: 3 }]}>We didn&apos;t find claims that your site contradicts.</Text>
          )}
          {isPro && x.unconfirmedClaims.length ? (
            <View style={{ marginTop: 6 }} wrap={false}>
              <Text style={s.h3}>Claims AI makes that your site doesn&apos;t confirm</Text>
              <Text style={[s.small, { marginTop: 2 }]}>Not wrong, just not stated on your site. If a claim is true, state it on your site so AI can quote you.</Text>
              {x.unconfirmedClaims.map((c, i) => (
                <Text key={i} style={[s.body, { marginTop: 3 }]}>
                  - {clean(c.claim)} <Text style={{ color: C.muted, fontSize: 7.5 }}>({short(c.engine)})</Text>
                </Text>
              ))}
            </View>
          ) : null}
        </Section>

        {/* glue={false}: a table can span pages, so it can't be glued to the title (which would make it unbreakable). */}
        <Section n={3} glue={false} title="Who gets recommended instead" intro="Share of voice = a brand's mentions as a share of all tracked-brand mentions. Engine columns show how often each brand appears in that engine's answers.">
          {/* One View per table: the fixed header row repeats on every page the table spans. */}
          <View>
            <View style={[s.trow, { borderBottomColor: C.ink, backgroundColor: "#FFFFFF" }]} minPresenceAhead={40} wrap={false} fixed>
              <Text style={[s.th, { flex: 1 }]}>Brand</Text>
              <Text style={[s.th, { width: 78 }]}>Share of voice</Text>
              <Text style={[s.th, { width: 40 }]}>Recom.</Text>
              <Text style={[s.th, { width: 30 }]}>Won</Text>
              {engines.map((e) => (
                <Text key={e} style={[s.th, { width: 40, textAlign: "center" }]}>
                  {short(e)}
                </Text>
              ))}
            </View>
            {m.brands.slice(0, 14).map((b) => (
              <View key={b.key} style={[s.trow, b.isTarget ? { backgroundColor: C.soft } : {}]} wrap={false}>
                <Text style={[s.td, { flex: 1, fontWeight: b.isTarget ? 600 : 400 }]}>
                  {clean(b.name)}
                  {b.isTarget ? " (you)" : r.competitors.find((c) => c.key === b.key)?.discovered ? " · discovered" : ""}
                </Text>
                <View style={[s.row, { width: 78, alignItems: "center", paddingHorizontal: 4 }]}>
                  <Bar value={b.sov} max={maxSov} color={b.isTarget ? accent : "#A8A29E"} width={44} />
                  <Text style={{ fontSize: 7, marginLeft: 4 }}>{pct(b.sov)}</Text>
                </View>
                <Text style={[s.td, { width: 40 }]}>{pct(b.recRate)}</Text>
                <Text style={[s.td, { width: 30 }]}>{b.promptsWon}</Text>
                {engines.map((e) => (
                  <Text key={e} style={[s.td, { width: 40, textAlign: "center", fontSize: 7.2 }]}>
                    {pct(b.perEngine[e])}
                  </Text>
                ))}
              </View>
            ))}
          </View>
        </Section>

        <Section n={4} glue={false} title="Question-by-question evidence" intro="Each cell shows how many of that engine's answers mentioned you (mentioned / answers). The winner is the brand mentioned most across all engines.">
          {/* One View per table: the fixed header row repeats on every page the table spans. */}
          <View>
            <View style={[s.trow, { borderBottomColor: C.ink, backgroundColor: "#FFFFFF" }]} minPresenceAhead={40} wrap={false} fixed>
              <Text style={[s.th, { flex: 1 }]}>Buyer question</Text>
              <Text style={[s.th, { width: 70 }]}>Winner</Text>
              {engines.map((e) => (
                <Text key={e} style={[s.th, { width: 38, textAlign: "center" }]}>
                  {short(e)}
                </Text>
              ))}
            </View>
            {[
              { title: unbranded.length && branded.length ? "Questions that don't name you" : null, rows: unbranded },
              { title: "Questions that name you (wins here are expected)", rows: branded },
            ]
              .filter((g) => g.rows.length)
              .flatMap((g) => [
                g.title ? (
                  <View key={`g-${g.title}`} style={[s.trow, { backgroundColor: C.soft }]} wrap={false} minPresenceAhead={30}>
                    <Text style={[s.th, { color: C.ink }]}>
                      {g.title} · {g.rows.length}
                    </Text>
                  </View>
                ) : null,
                ...g.rows.map((p) => (
                  <View key={p.id} style={s.trow} wrap={false}>
                    <Text style={[s.td, { flex: 1 }]}>
                      {clean(p.text)} <Text style={{ fontSize: 6, color: C.faint }}>{p.intent === "branded" ? "ABOUT YOU" : p.intent.toUpperCase()}</Text>
                    </Text>
                    <Text style={[s.td, { width: 70, fontWeight: p.winnerIsTarget ? 600 : 400, color: p.winnerIsTarget ? accent : C.ink }]}>
                      {clean(p.winner ?? "-")}
                      {p.winnerIsTarget && p.intent === "branded" ? <Text style={{ fontSize: 6, color: C.faint, fontWeight: 400 }}> (expected)</Text> : null}
                    </Text>
                    {engines.map((e) => {
                      const c = p.perEngine[e];
                      return (
                        <View key={e} style={{ width: 38, paddingHorizontal: 4 }}>
                          {c ? c.total === 0 && c.noResult ? <Text style={[s.small, { fontSize: 6, textAlign: "center" }]}>no AIO</Text> : <Cell k={c.mentioned} n={c.total} /> : <Text style={[s.small, { textAlign: "center" }]}>-</Text>}
                        </View>
                      );
                    })}
                  </View>
                )),
              ])}
          </View>
          <Text style={[s.small, { marginTop: 5 }]}>
            &quot;-&quot; not answered: the engine was unavailable or gave no answer for this question. &quot;no AIO&quot;: Google showed no AI Overview. Neither is counted in any rate.
          </Text>
          {links.answers ? (
            <Text style={[s.small, { marginTop: 4 }]}>
              Every raw AI answer and its sources, filterable by question, engine and brand: <Link src={links.answers} style={s.link}>open online</Link>
            </Text>
          ) : null}
        </Section>

        <Section n={5} title="Where AI gets its information" intro={`The engines cited ${m.sources.totalCitations} sources. The outreach list shows frequently cited pages that mention your competitors but not you. These are the pages to get onto.`}>
          <View style={[s.card, { marginBottom: 8 }]} wrap={false}>
            <Text style={s.eyebrow}>Citations by source type</Text>
            <View style={[s.row, { flexWrap: "wrap", marginTop: 4 }]}>
              {Object.entries(m.sources.share)
                .sort((a, b) => b[1] - a[1])
                .map(([t, v]) => (
                  <View key={t} style={{ width: "50%", paddingRight: 12, marginTop: 4 }}>
                    <View style={[s.row, { justifyContent: "space-between" }]}>
                      <Text style={{ fontSize: 8 }}>{SOURCE_LABELS[t as SourceType] ?? t}</Text>
                      <Text style={{ fontSize: 8, color: C.muted }}>{pct(v)}</Text>
                    </View>
                    <Bar value={v} max={Math.max(...Object.values(m.sources.share))} color={t === "own" ? accent : "#A8A29E"} />
                  </View>
                ))}
            </View>
          </View>
          {/* One View per table: the fixed header row repeats on every page the table spans. */}
          <View>
            <View style={[s.trow, { borderBottomColor: C.ink, backgroundColor: "#FFFFFF" }]} minPresenceAhead={40} wrap={false} fixed>
              <Text style={[s.th, { flex: 1 }]}>Page AI cites</Text>
              <Text style={[s.th, { width: 92 }]}>Mentions</Text>
              <Text style={[s.th, { width: 100 }]}>Cited by</Text>
              <Text style={[s.th, { width: 92 }]}>Action</Text>
            </View>
            {outreach.map((o) => (
              <View key={o.url} style={[s.trow, { alignItems: "flex-start" }]} wrap={false}>
                <View style={[s.td, { flex: 1 }]}>
                  <Link src={o.url} style={{ color: C.ink, fontWeight: 600, fontSize: 7.8, textDecoration: "none" }}>
                    {clean(o.title || o.domain)}
                  </Link>
                  <Text style={s.small}>
                    {o.domain} · {SOURCE_LABELS[o.type as SourceType] ?? o.type}
                  </Text>
                  {o.note ? <Text style={[s.small, { color: C.amber }]}>{clean(o.note)}</Text> : null}
                </View>
                <Text style={[s.td, { width: 92 }]}>
                  {o.competitorsMentioned
                    .slice(0, 3)
                    .map((k) => clean(m.brands.find((b) => b.key === k)?.name ?? k))
                    .join(", ") || "-"}
                </Text>
                <View style={[s.td, { width: 100 }]}>
                  <Text style={{ color: C.ink }}>{o.citations}×</Text>
                  <Text style={{ color: C.muted }}>{sortEngines(o.engines).map(short).join(", ")}</Text>
                </View>
                <Text style={[s.td, { width: 92, fontWeight: 600 }]}>{clean(o.action)}</Text>
              </View>
            ))}
          </View>
          {x.outreach.length === 0 ? <Text style={[s.muted, { marginTop: 4 }]}>No frequently cited third-party pages left you out.</Text> : null}
          {!isPro && x.outreach.length > 8 ? <Text style={[s.small, { marginTop: 5 }]}>{x.outreach.length - 8} more pages are listed in {full}.</Text> : null}
          {x.competitorPages.length ? (
            <View style={{ marginTop: 10 }}>
              <View wrap={false} minPresenceAhead={60}>
                <Text style={s.h3}>Competitor pages AI trusts: study these, don&apos;t pitch them</Text>
                <Text style={[s.small, { marginTop: 2, marginBottom: 4 }]}>Your competitors&apos; own pages that AI keeps citing. See what they say that you don&apos;t.</Text>
              </View>
              <View style={[s.trow, { borderBottomColor: C.ink, backgroundColor: "#FFFFFF" }]} minPresenceAhead={40} wrap={false} fixed>
                <Text style={[s.th, { flex: 1 }]}>Competitor page</Text>
                <Text style={[s.th, { width: 92 }]}>Brand</Text>
                <Text style={[s.th, { width: 100 }]}>Cited by</Text>
              </View>
              {x.competitorPages.map((c) => (
                <View key={c.url} style={[s.trow, { alignItems: "flex-start" }]} wrap={false}>
                  <View style={[s.td, { flex: 1 }]}>
                    <Link src={c.url} style={{ color: C.ink, fontWeight: 600, fontSize: 7.8, textDecoration: "none" }}>
                      {clean(c.title || c.domain)}
                    </Link>
                    <Text style={s.small}>{c.domain}</Text>
                  </View>
                  <Text style={[s.td, { width: 92 }]}>{clean(c.brand)}</Text>
                  <View style={[s.td, { width: 100 }]}>
                    <Text style={{ color: C.ink }}>{c.citations}×</Text>
                    <Text style={{ color: C.muted }}>{sortEngines(c.engines).map(short).join(", ")}</Text>
                  </View>
                </View>
              ))}
            </View>
          ) : null}
        </Section>

        <Section n={6} title="Technical checks" intro="Pass/fail gates that can stop AI engines from reading or quoting your site. Optional items have no proven effect on AI citations.">
          {r.tech.map((t) => (
            <View key={t.id} style={[s.row, { gap: 7, marginBottom: 6 }]} wrap={false}>
              <StatusDot status={t.status} hygiene={t.hygiene} />
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: 600, fontSize: 8.5 }}>
                  {clean(t.label)}
                  {t.hygiene ? <Text style={{ fontSize: 6.5, color: C.faint, fontWeight: 400 }}>{"  "}OPTIONAL</Text> : null}
                </Text>
                <Text style={s.small}>{clean(t.detail)}</Text>
              </View>
            </View>
          ))}
        </Section>

        <Section n={7} title="Content gaps" intro="Page types AI engines lean on when they recommend vendors, and whether your site has them.">
          {!siteRead ? <Text style={[s.muted, { marginBottom: 5 }]}>We couldn&apos;t read enough of {r.domain} to check these reliably, so they&apos;re marked &ldquo;Not checked&rdquo;.</Text> : null}
          <View style={[s.row, { flexWrap: "wrap", gap: 5 }]}>
            {(
              [
                ["Comparison pages (vs)", m.site.urlInventory.hasCompare],
                ["Alternatives pages", m.site.urlInventory.hasAlternatives],
                ["Clear pricing page", m.site.urlInventory.hasPricing],
                ["FAQ", m.site.urlInventory.hasFaq],
                ["Case studies / customers", m.site.urlInventory.hasCaseStudies],
                ["About / company page", m.site.urlInventory.hasAbout],
              ] as const
            ).map(([l, ok]) => (
              <View key={l} style={[s.card, s.row, { width: "32.5%", justifyContent: "space-between", padding: 7 }]}>
                <Text style={{ fontSize: 8 }}>{l}</Text>
                <Text style={{ fontSize: 8, color: !siteRead ? C.muted : ok ? C.green : C.red }}>{!siteRead ? "Not checked" : ok ? "Found" : "Missing"}</Text>
              </View>
            ))}
          </View>
          {m.site.pages.length > 0 ? (
            <View style={{ marginTop: 8 }}>
              <View style={[s.trow, { borderBottomColor: C.ink, backgroundColor: "#FFFFFF" }]} minPresenceAhead={40} wrap={false} fixed>
                <Text style={[s.th, { flex: 1 }]}>Key page</Text>
                <Text style={[s.th, { width: 50 }]}>Words</Text>
                <Text style={[s.th, { width: 60 }]}>Statistics</Text>
                <Text style={[s.th, { width: 130 }]}>Structured data</Text>
              </View>
              {m.site.pages.map((p) => (
                <View key={p.url} style={s.trow} wrap={false}>
                  <Text style={[s.td, { flex: 1 }]}>{clean(p.url.replace(/^https?:\/\//, ""))}</Text>
                  <Text style={[s.td, { width: 50 }]}>{p.words}</Text>
                  <Text style={[s.td, { width: 60, color: p.stats < 2 ? C.red : C.ink }]}>{p.stats}</Text>
                  <Text style={[s.td, { width: 130, color: C.muted }]}>{p.jsonLdTypes.slice(0, 3).join(", ") || "none"}</Text>
                </View>
              ))}
            </View>
          ) : null}
        </Section>

        <Section n={8} glue={false} title="Fix kit" intro="Ready-to-paste assets drafted from your own site's facts. Review before publishing.">
          {isPro && r.fixkit ? (
            <FixKit kit={r.fixkit} />
          ) : (
            <Text style={s.muted}>
              {!isPro
                ? lockedIn("The drafted FAQ, comparison page, facts page and pitch emails", true)
                : x.fixkitPending
                  ? "The fix kit is still being drafted. It will appear in the online report automatically (usually within a few hours)."
                  : "The fix kit couldn't be drafted for this report."}
            </Text>
          )}
        </Section>

        <Section n={9} title="Your 30/60/90-day plan" intro="Quick wins first, then the higher-impact off-site work that takes longer. Within each phase, fixes are ranked by strength of evidence.">
          {links.plan ? (
            <Text style={[s.small, { marginBottom: 4 }]}>
              Work through it as a shared checklist: <Link src={links.plan} style={s.link}>open the action plan</Link>
            </Text>
          ) : null}
          {[30, 60, 90].flatMap((phase) => {
            const list = r.fixes.filter((f) => f.phase === phase);
            if (!list.length) return [];
            return [
              <Text key={`h${phase}`} style={[s.h3, { marginBottom: 4 }]} minPresenceAhead={80}>
                First {phase} days
              </Text>,
              ...list.map((f) => (
                  <View key={f.id} style={[s.card, { marginBottom: 6 }]} wrap={false}>
                    <View style={[s.row, { alignItems: "center", flexWrap: "wrap" }]}>
                      <Text style={{ fontWeight: 600, fontSize: 9.5 }}>{clean(f.title)}</Text>
                      <Text style={s.chip}>{f.impact} impact</Text>
                      <Text style={s.chip}>{f.effort} effort</Text>
                    </View>
                    <Text style={[s.muted, { marginTop: 4 }]}>{clean(f.why)}</Text>
                    <Text style={[s.body, { marginTop: 4 }]}>{clean(f.how)}</Text>
                    {f.evidence.length ? (
                      <Text style={[s.small, { marginTop: 4 }]}>
                        Evidence:{" "}
                        {f.evidence.map((id, i) => (
                          <Text key={id}>
                            {i > 0 ? "; " : ""}
                            {EVIDENCE[id]?.url ? (
                              <Link src={EVIDENCE[id].url} style={{ color: C.muted }}>
                                {EVIDENCE[id].source}
                              </Link>
                            ) : (
                              EVIDENCE[id]?.source ?? id
                            )}
                          </Text>
                        ))}
                      </Text>
                    ) : null}
                  </View>
              )),
            ];
          })}
        </Section>

        <Section n={10} title="Methodology and caveats">
          <View style={[s.row, { gap: 10 }]} wrap={false}>
            <View style={[s.card, { flex: 1 }]}>
              <Text style={{ fontWeight: 600 }}>How this report was produced</Text>
              {allEngines.map((e) => (
                <Text key={e} style={[s.small, { marginTop: 3 }]}>
                  <Text style={{ color: C.ink }}>{label(e)}</Text>: {m.engineVia[e] === "demo" ? "demo data" : ENGINE_LABELS[(m.engineVia[e] ?? e) as EngineId]?.via ?? m.engineVia[e]}
                </Text>
              ))}
              <Text style={[s.small, { marginTop: 3 }]}>
                {m.overall.promptsTotal} buyer questions, {m.overall.answersTotal} valid answers, collected {new Date(when).toUTCString().slice(0, 16)} (US, English).
              </Text>
            </View>
            <View style={[s.card, { flex: 1 }]}>
              <Text style={{ fontWeight: 600 }}>How the score works</Text>
              <Text style={[s.small, { marginTop: 3 }]}>
                AI Visibility Score = {SCORE_WEIGHTS.mention * 100}% mention rate + {SCORE_WEIGHTS.sov * 100}% share of voice (relative to the leader) + {SCORE_WEIGHTS.citation * 100}% citation rate + {SCORE_WEIGHTS.sentiment * 100}% sentiment + {SCORE_WEIGHTS.tech * 100}% technical checks. Engines are weighted equally.
              </Text>
              <Text style={{ fontWeight: 600, marginTop: 6 }}>Caveats</Text>
              {[
                "AI answers vary between runs, so we report how often you appear, not a rank.",
                "API answers can differ from what people see in apps; each engine is labelled with how it was collected.",
                "This report measures AI answers at one point in time. It can't guarantee future answers.",
              ].map((c) => (
                <Text key={c} style={[s.small, { marginTop: 2 }]}>
                  - {c}
                </Text>
              ))}
            </View>
          </View>
        </Section>

        <View style={{ marginTop: 18, padding: 10, backgroundColor: C.soft, borderRadius: 6 }} wrap={false}>
          {wl?.bookingUrl ? (
            <Text>
              Questions about this report? Talk to {by}: <Link src={wl.bookingUrl} style={s.link}>{wl.bookingUrl}</Link>
              {wl.contactEmail ? ` · ${wl.contactEmail}` : ""}
            </Text>
          ) : wl?.contactEmail ? (
            <Text>Questions about this report? Email {by} at {wl.contactEmail}.</Text>
          ) : null}
          {links.report ? (
            <Text style={[s.small, { marginTop: wl?.bookingUrl || wl?.contactEmail ? 4 : 0 }]}>
              Interactive version with every raw answer: <Link src={links.report} style={s.link}>open the online report</Link>. Anyone with this PDF can open that link, so share it the way you would the report itself.
            </Text>
          ) : null}
          <Text style={[s.small, { marginTop: 4 }]}>Independent analysis. Not affiliated with any AI provider.</Text>
        </View>
      </Page>
    </Document>
  );
}

function FixKit({ kit }: { kit: NonNullable<ViewReport["fixkit"]> }) {
  const cp = kit.comparisonPage;
  const assets: [string, string][] = [["FAQ answering your buyers' questions", kit.faq.map((f) => `Q: ${f.q}\nA: ${f.a}`).join("\n\n")]];
  if (cp)
    assets.push([
      "Comparison page outline",
      `${cp.h1}\n\n${cp.intro}\n\n${cp.rows.map((r) => `${r.feature}: us: ${r.us} / them: ${r.them}`).join("\n")}\n\nWho should choose which\n${cp.whoShouldChoose}\n\n${cp.faq.map((f) => `${f.q}\n${f.a}`).join("\n\n")}`,
    ]);
  if (kit.factsPage) assets.push(["\"At a glance\" facts page", kit.factsPage]);
  kit.pitchEmails.forEach((e) => assets.push([`Pitch email: ${e.to}`, `Subject: ${e.subject}\n\n${e.body}`]));
  if (kit.redditGuide.length) assets.push(["Reddit participation guide", kit.redditGuide.map((x) => `- ${x}`).join("\n")]);
  if ((kit.contentPlan ?? []).length)
    assets.push([
      "4-week social & community content plan",
      [1, 2, 3, 4]
        .map((w) => `WEEK ${w}\n` + (kit.contentPlan ?? []).filter((c) => c.week === w).map((c) => `- ${c.channel}: ${c.title}\n  ${c.angle}${c.question ? `\n  Targets: "${c.question}"` : ""}`).join("\n"))
        .join("\n\n"),
    ]);
  return (
    <>
      {assets.map(([t, body]) => (
        <View key={t} style={{ marginBottom: 8 }}>
          <Text style={{ fontWeight: 600 }} minPresenceAhead={40}>
            {clean(t)}
          </Text>
          <Text style={s.pre}>{clean(body)}</Text>
        </View>
      ))}
    </>
  );
}

/** A move in percentage points: coloured with "clear" only when it's bigger than run-to-run noise, else grey with ±. */
function Move({ c }: { c: Change }) {
  const n = Math.abs(c.points);
  const pts = `${c.points > 0 ? "+" : c.points < 0 ? "-" : ""}${n} pt${n === 1 ? "" : "s"}`;
  if (!c.clear)
    return (
      <Text style={[s.td, { width: 92, color: C.faint }]}>
        {pts} <Text style={{ fontSize: 6.5 }}>± normal variation</Text>
      </Text>
    );
  return (
    <Text style={[s.td, { width: 92, color: c.points > 0 ? C.green : C.red, fontWeight: 600 }]}>
      {c.points > 0 ? "↑" : "↓"} {pts} <Text style={{ fontSize: 6.5 }}>clear {c.points > 0 ? "gain" : "drop"}</Text>
    </Text>
  );
}

const pctOf = (c: { k: number; n: number }) => `${c.n ? Math.round((c.k / c.n) * 100) : 0}%`;
const shortQ = (t: string, n = 95) => (t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t);

/** Before/after on like-for-like data (lib/compare): the same verdict, scope and noise test as the web report. */
function ChangesBlock({ now, before }: { now: ViewReport; before: ViewReport }) {
  const c = compareRuns(before, now, label);
  const copy = changesCopy(before, now, c);
  const upgrade = copy.variant === "snapshot";
  const rows: [string, Change][] = [["Answers that mention you", c.overall], ...c.engines.map((e) => [label(e), c.perEngine[e]] as [string, Change])];
  if (c.ownCitations) rows.push(["Answers that cite your own site", c.ownCitations]);
  return (
    <View style={[s.card, { marginTop: 14 }]}>
      <View wrap={false}>
        <Text style={s.eyebrow}>{copy.eyebrow}</Text>
        <Text style={{ fontSize: 12, fontWeight: 600, marginTop: 2 }}>{clean(copy.title)}</Text>
        <Text style={{ fontSize: 10, fontWeight: 600, marginTop: 5, lineHeight: 1.3 }}>{clean(c.verdict)}</Text>
        <Text style={[s.small, { marginTop: 3 }]}>
          {clean(copy.scope)} A change only counts as clear when it&apos;s bigger than run-to-run noise (a 95% significance test); smaller moves are grey, marked ±.
        </Text>
      </View>
      {c.overall.before.n > 0 ? (
        <View style={{ marginTop: 6 }} wrap={false}>
          <View style={[s.trow, { borderBottomColor: C.line }]}>
            <Text style={[s.th, { flex: 1 }]}> </Text>
            <Text style={[s.th, { width: 78 }]}>{upgrade ? "Snapshot" : "Before"}</Text>
            <Text style={[s.th, { width: 78 }]}>{upgrade ? "Pro Report" : "Now"}</Text>
            <Text style={[s.th, { width: 92 }]}>Change</Text>
          </View>
          {rows.map(([l, d]) => (
            <View key={l} style={s.trow}>
              <Text style={[s.td, { flex: 1 }]}>{clean(l)}</Text>
              <Text style={[s.td, { width: 78, color: C.muted }]}>
                {pctOf(d.before)} <Text style={{ fontSize: 6.5 }}>({d.before.k}/{d.before.n})</Text>
              </Text>
              <Text style={[s.td, { width: 78, fontWeight: 600 }]}>
                {pctOf(d.now)} <Text style={{ fontSize: 6.5, fontWeight: 400, color: C.muted }}>({d.now.k}/{d.now.n})</Text>
              </Text>
              <Move c={d} />
            </View>
          ))}
          <View style={s.trow}>
            <Text style={[s.td, { flex: 1 }]}>AI Visibility Score</Text>
            <Text style={[s.td, { width: 78, color: C.muted }]}>{before.score}</Text>
            <Text style={[s.td, { width: 78, fontWeight: 600 }]}>{now.score}</Text>
            <Text style={[s.td, { width: 92, color: C.faint, fontSize: 6.5 }]}>{upgrade ? "not like for like" : "not tested for chance"}</Text>
          </View>
        </View>
      ) : null}
    </View>
  );
}

/** The questions that moved, under the verdict (lib/compare): grey ± unless the change is clear, never green/red on noise. */
function ChangesQuestions({ now, before }: { now: ViewReport; before: ViewReport }) {
  const c = compareRuns(before, now, label);
  const upgrade = changesCopy(before, now, c).variant === "snapshot";
  const qs: [string, typeof c.more][] = [
    ["Now mentioned more", c.more.slice(0, 5)],
    ["Now mentioned less", c.less.slice(0, 5)],
  ];
  if (!c.more.length && !c.less.length) return null;
  return (
    <View style={[s.card, { marginTop: 12 }]}>
      <Text style={s.eyebrow} minPresenceAhead={40}>
        {upgrade ? "Questions that moved since your Snapshot" : "Questions that moved"}
      </Text>
      <View style={[s.row, { gap: 10, marginTop: 4 }]}>
        {qs.map(([t, items]) =>
          items.length ? (
            <View key={t} style={{ flex: 1 }}>
              <Text style={{ fontSize: 8, fontWeight: 600 }}>{t}</Text>
              {items.map((q) => (
                <View key={q.text} style={{ marginTop: 3 }} wrap={false}>
                  <Text style={{ fontSize: 7.5, lineHeight: 1.3 }}>{clean(shortQ(q.text))}</Text>
                  <Text style={[s.small, { color: q.clear ? (q.points > 0 ? C.green : C.red) : C.faint }]}>
                    {q.before.k} of {q.before.n} → {q.now.k} of {q.now.n} answers · {q.clear ? "clear change" : "± may be noise"}
                  </Text>
                </View>
              ))}
            </View>
          ) : (
            <View key={t} style={{ flex: 1 }} />
          ),
        )}
      </View>
    </View>
  );
}

/** Compact "Start here" box for page 1: the same three actions as the web report (lib/start-here). */
function StartHereBox({ actions, links }: { actions: StartAction[]; links: PdfLinks }) {
  if (!actions.length) return null;
  // Plan task #1 links to the plan itself; the rest to the same anchor in the online report.
  const online = (href: string) => (/^https?:/.test(href) ? href : links.report ? `${links.report}${href}` : undefined);
  return (
    <View style={[s.card, { marginTop: 12, borderColor: "#BDB8B0" }]} wrap={false}>
      <Text style={s.eyebrow}>Start here</Text>
      <View style={[s.row, { gap: 8, marginTop: 4 }]}>
        {actions.map((a, i) => {
          const href = online(a.href);
          return (
            <View key={a.key} style={{ flex: 1 }}>
              <Text style={{ fontSize: 8.5, fontWeight: 600, lineHeight: 1.3 }}>
                {i + 1}. {clean(a.title)}
              </Text>
              <Text style={[s.small, { marginTop: 2 }]}>{clean(a.why)}</Text>
              {a.how ? <Text style={{ fontSize: 7.5, lineHeight: 1.35, marginTop: 2 }}>{clean(a.how)}</Text> : null}
              {href ? (
                <Link src={href} style={[s.small, s.link, { marginTop: 2 }]}>
                  {i === 0 ? "Open in the plan" : a.cta}
                </Link>
              ) : null}
            </View>
          );
        })}
      </View>
    </View>
  );
}

/**
 * Fetch a PNG/JPEG logo for the PDF; anything else (SVG, WebP, slow hosts, >2 MB) is skipped.
 * The URL is agency-controlled, so it goes through the SSRF guard (every redirect hop, resolved addresses checked),
 * with a 3-second deadline and a streamed 2 MB cap, and the bytes must really be a PNG or JPEG.
 */
export async function fetchPdfImage(url?: string | null): Promise<PdfImage | undefined> {
  if (!url || !/^https?:\/\//i.test(url)) return undefined;
  const res = await safeFetch(url, { timeoutMs: 3000, maxBytes: 2_000_000, overflow: "fail", maxRedirects: 3, headers: { accept: "image/png,image/jpeg" } });
  const type = res.headers?.get("content-type") ?? "";
  if (!res.ok || !/image\/(png|jpe?g)/i.test(type)) return undefined;
  const data = res.body;
  const isPng = data.length > 8 && data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  const isJpg = data.length > 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (!isPng && !isJpg) return undefined;
  return { data, format: isPng ? "png" : "jpg" };
}

export async function renderReportPdf(r: ViewReport, opts: { links: PdfLinks; previous?: ViewReport; agencyLogo?: PdfImage; stats?: AnswerStats | null }) {
  registerFonts();
  return renderToBuffer(<ReportDoc r={r} links={opts.links} previous={opts.previous} agencyLogo={opts.agencyLogo} stats={opts.stats} />);
}
