import { nowMs } from "@/lib/time";
import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { io } from "next/cache";
import { desc, eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { isAdmin } from "@/lib/session";
import { createReport, kickoff } from "@/lib/reports";
import { normalizeDomain } from "@/lib/domains";
import { appUrl, env } from "@/lib/env";
import { PageLoading } from "@/components/PageLoading";
import { CopyButton } from "@/components/report/CopyButton";
import type { StoredMetrics } from "@/lib/view";

export const metadata: Metadata = { title: "Prospects (admin)", robots: { index: false } };

const MAX_BATCH = 15;

/** Paste "domain, first name, email" lines → one free check per company (no email is sent to them). */
async function addProspects(fd: FormData) {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  const db = await getDb();
  const segment = String(fd.get("segment") ?? "").trim().slice(0, 60) || null;
  const lines = String(fd.get("list") ?? "")
    .split(/\r?\n/)
    .map((l) => l.split(/[,\t;]/).map((x) => x.trim()))
    .filter((p) => p[0]);
  const existing = new Set((await db.select({ d: schema.prospects.domain }).from(schema.prospects)).map((x) => x.d));
  let added = 0;
  for (const [rawDomain, contactName, contactEmail] of lines) {
    if (added >= MAX_BATCH) break;
    const domain = normalizeDomain(rawDomain);
    if (!domain || existing.has(domain)) continue;
    existing.add(domain);
    // email: null → the pipeline never emails the prospect; you send the outreach yourself.
    const r = await createReport({ kind: "teaser", domain, email: null, source: "outreach" });
    await db.insert(schema.prospects).values({
      domain,
      contactName: contactName || null,
      contactEmail: contactEmail || null,
      segment,
      source: "admin",
      teaserReportId: r.id,
      status: "checking",
    });
    await kickoff(r.id);
    added++;
  }
  revalidatePath("/admin/prospects");
  redirect(`/admin/prospects?added=${added}`);
}

async function setStatus(fd: FormData) {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  const db = await getDb();
  const status = String(fd.get("status"));
  if (!["checking", "ready", "sent", "replied", "won", "skip"].includes(status)) return;
  // Record when it was sent, so follow-ups come due 4 days later.
  await db
    .update(schema.prospects)
    .set({ status, ...(status === "sent" ? { sentAt: new Date() } : {}) })
    .where(eq(schema.prospects.id, String(fd.get("id"))));
  revalidatePath("/admin/prospects");
}

type LbInfo = { leaderboard: string; category: string; rank: number; of: number; share: number; leader: string; leaderShare: number };

/** Draft built from a published category leaderboard (no per-prospect check needed). */
function leaderboardDraft(p: { contactName: string | null; companyName: string | null; domain: string }, x: LbInfo) {
  const brand = p.companyName ?? p.domain;
  const hi = firstName(p.contactName) ? `Hi ${firstName(p.contactName)},` : "Hi,";
  const pc = (v: number) => `${Math.round(v * 100)}%`;
  const link = `${appUrl}/ai-leaderboard/${x.leaderboard}`;
  const subject = `${brand} is #${x.rank} in AI recommendations for ${x.category}`;
  const body = `${hi}

We asked ChatGPT, Gemini, Perplexity, Claude and Google's AI Overviews the questions buyers ask about ${x.category}, live, several times each.

${brand} came up in ${pc(x.share)} of answers (#${x.rank} of ${x.of}). ${x.leader} came up in ${pc(x.leaderShare)}.

The full ranking, the pages AI cites and every question we asked:
${link}

If it's useful, the full report shows exactly which pages AI reads before it picks ${x.leader}, and what to fix to close the gap. Happy to send a free quick check for ${brand} too.

${env.FOUNDER_NAME}

P.S. Not relevant? Reply "no" and I won't follow up.`;
  return { subject, body };
}

function firstName(n: string | null) {
  return n ? n.split(/\s+/)[0] : "";
}

/** Personalised cold email built only from the prospect's real free-check result. */
function draftEmail(p: { contactName: string | null; domain: string; segment?: string | null }, r: { id: string; accessToken: string }, m: StoredMetrics) {
  const brand = m.site.brandName;
  const total = m.overall.answersTotal;
  const mine = Math.round(m.overall.mentionRate * total);
  const rivals = m.brands.filter((b) => !b.isTarget);
  const top = rivals[0];
  const topN = top ? Math.round(top.mentionRate * total) : 0;
  const lostPrompt = m.prompts.find((x) => !x.winnerIsTarget && x.winner)?.text ?? m.prompts[0]?.text;
  const link = `${appUrl}/t/${r.id}?t=${r.accessToken}`;
  const hi = firstName(p.contactName) ? `Hi ${firstName(p.contactName)},` : "Hi,";
  const behind = top && topN > mine;
  // Agencies: their own result is the hook; the offer is white-label reports for their clients.
  if ((p.segment ?? "").toLowerCase().startsWith("agenc")) {
    return {
      subject: `${brand} in AI answers (and a white-label offer)`,
      body: `${hi}

I ran ${brand} itself through our AI visibility check: we asked ChatGPT and Perplexity ${m.overall.promptsTotal} questions your buyers ask${lostPrompt ? `, like "${lostPrompt}"` : ""}. ${brand} came up in ${mine} of ${total} answers${top ? `; ${top.name} came up in ${topN}` : ""}.

Your results (free, no signup): ${link}

Clients keep asking agencies why AI doesn't recommend them. We make white-label versions of the full report (6 AI engines, the pages AI cites, a ranked fix plan) with your logo and booking link: $39.90 a report in a 10-pack ($129 for a 3-report starter), credits never expire, and you earn 30% on anything clients buy through your link.

Want a free white-label report on a client you're pitching this month?

${env.FOUNDER_NAME}

P.S. Not relevant? Reply "no" and I won't follow up.`,
      behind: !!behind,
      mine,
      topN,
      total,
      top: top?.name ?? null,
    };
  }
  const subject = behind ? `${top.name} vs ${brand} in ChatGPT` : `How ChatGPT describes ${brand}`;
  const body = behind
    ? `${hi}

I asked ChatGPT and Perplexity ${m.overall.promptsTotal} questions your buyers ask, like "${lostPrompt}".

${top.name} came up in ${topN} of ${total} answers. ${brand} came up in ${mine}.

Here's the full breakdown, with the answers and the pages the AI cited (free, no signup):
${link}

I built a tool that maps exactly which pages AI reads before recommending a competitor, and what to fix. Happy to walk you through it if useful.

${env.FOUNDER_NAME}

P.S. Not relevant? Reply "no" and I won't follow up.`
    : `${hi}

I asked ChatGPT and Perplexity ${m.overall.promptsTotal} questions your buyers ask. ${brand} came up in ${mine} of ${total} answers${top ? `, ahead of ${top.name} (${topN})` : ""}. Nice.

Here's what the AI actually said, and the pages it cited (free, no signup):
${link}

Worth checking whether that holds on Gemini, Claude and Google's AI Overviews too. That's what the full report covers.

${env.FOUNDER_NAME}

P.S. Not relevant? Reply "no" and I won't follow up.`;
  return { subject, body, behind, mine, topN, total, top: top?.name ?? null };
}

async function ProspectsInner(props: PageProps<"/admin/prospects">) {
  await io();
  if (!(await isAdmin())) redirect("/admin");
  const sp = await props.searchParams;
  const db = await getDb();
  const all = await db.select().from(schema.prospects).orderBy(desc(schema.prospects.createdAt)).limit(500);
  const ids = all.map((p) => p.teaserReportId).filter((x): x is string => !!x);
  const reports = ids.length ? await db.select().from(schema.reports).where(inArray(schema.reports.id, ids)) : [];
  const byId = new Map(reports.map((r) => [r.id, r]));
  // Views: "today" = the next 15 ready-to-send drafts (agencies first); "followup" = sent 4+ days ago, no reply yet.
  const view = sp.view === "today" || sp.view === "followup" ? sp.view : "all";
  const ready = (p: (typeof all)[number]) => (p.teaserReportId && byId.get(p.teaserReportId)?.status === "complete") || !!(p.personalization as LbInfo | null)?.leaderboard;
  const unsent = all.filter((p) => !["sent", "replied", "won", "skip"].includes(p.status) && ready(p));
  const today = [...unsent].sort((a, b) => Number(/agenc/i.test(b.segment ?? "")) - Number(/agenc/i.test(a.segment ?? ""))).slice(0, 15);
  const followup = all.filter((p) => p.status === "sent" && p.sentAt && nowMs() - p.sentAt.getTime() >= 4 * 864e5);
  const prospects = view === "today" ? today : view === "followup" ? followup : all.slice(0, 200);

  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <a href="/admin" className="text-sm text-muted underline">
        ← Admin
      </a>
      <h1 className="mt-2 text-2xl font-semibold">Prospects</h1>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        Paste target companies. Each gets a free check (about 1 minute, a few cents of API cost). Nothing is emailed to them: you get a personalised draft based on their real
        result to review and send yourself. Up to {MAX_BATCH} per batch.
      </p>
      {sp.added && <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Started {sp.added} free checks. Refresh in a minute or two.</p>}
      <nav className="mt-4 flex flex-wrap gap-2 text-sm" aria-label="Prospect views">
        {(
          [
            ["all", `All (${all.length})`],
            ["today", `Today's 15 (${today.length} ready)`],
            ["followup", `Follow up today (${followup.length})`],
          ] as const
        ).map(([v, l]) => (
          <a key={v} href={v === "all" ? "/admin/prospects" : `/admin/prospects?view=${v}`} className={`rounded-full border px-3 py-1 ${view === v ? "border-foreground bg-foreground text-white" : "border-line"}`}>
            {l}
          </a>
        ))}
      </nav>
      {view === "today" && <p className="mt-2 text-sm text-muted">Send these from your own inbox or LinkedIn, then mark each one sent. Agencies first.</p>}
      {view === "followup" && <p className="mt-2 text-sm text-muted">Sent 4+ days ago with no reply. One short follow-up each, then move on.</p>}

      <form action={addProspects} className="card mt-6 grid gap-3 p-5">
        <label className="text-sm">
          <span className="font-medium">One per line: domain, first name, email</span>
          <textarea
            name="list"
            rows={6}
            className="input mt-2 font-mono"
            placeholder={"savvycal.com, Derrick, derrick@savvycal.com\nacme-crm.io, Priya\nexample-agency.co"}
            required
          />
        </label>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="font-medium">Segment (optional)</span>
            <input name="segment" className="input mt-1 w-56" placeholder="e.g. scheduling SaaS" />
          </label>
          <button className="btn-primary">Run free checks</button>
        </div>
      </form>

      <div className="mt-8 space-y-4">
        {prospects.map((p) => {
          const r = p.teaserReportId ? byId.get(p.teaserReportId) : undefined;
          const m = r?.metrics as StoredMetrics | null | undefined;
          const ready = r?.status === "complete" && m;
          const d = ready ? draftEmail(p, r!, m!) : null;
          const lbInfo = (p.personalization as LbInfo | null)?.leaderboard ? (p.personalization as LbInfo) : null;
          const ld = !d && lbInfo ? leaderboardDraft(p, lbInfo) : null;
          return (
            <div key={p.id} className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {p.domain}
                    {p.contactName && <span className="ml-2 text-sm font-normal text-muted">{p.contactName}</span>}
                    {p.contactEmail && <span className="ml-2 text-sm font-normal text-muted">{p.contactEmail}</span>}
                  </p>
                  <p className="text-xs text-muted">
                    {p.segment ? `${p.segment} · ` : ""}
                    {r
                      ? ready
                        ? `score ${r.score} · mentioned in ${d!.mine}/${d!.total}${d!.top ? ` · ${d!.top} ${d!.topN}/${d!.total}` : ""}`
                        : `check: ${r.status}`
                      : lbInfo
                        ? `leaderboard #${lbInfo.rank} of ${lbInfo.of} · ${Math.round(lbInfo.share * 100)}% vs ${lbInfo.leader} ${Math.round(lbInfo.leaderShare * 100)}%`
                        : "no check"}
                    {r?.demo ? " · DEMO DATA" : ""}
                  </p>
                </div>
                <form action={setStatus} className="flex items-center gap-2">
                  <input type="hidden" name="id" value={p.id} />
                  <select name="status" defaultValue={p.status} className="rounded-lg border border-line bg-white px-2 py-1 text-sm" aria-label="Status">
                    {["checking", "ready", "sent", "replied", "won", "skip"].map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                  <button className="text-sm underline">Save</button>
                  {r && (
                    <a className="text-sm underline" href={`/t/${r.id}?t=${r.accessToken}`} target="_blank">
                      Results
                    </a>
                  )}
                </form>
              </div>
              {(d ?? ld) && (
                <div className="mt-4 rounded-xl bg-stone-50 p-4">
                  <div className="flex items-center justify-between gap-3">
                    <p className="text-sm">
                      <span className="text-muted">Subject:</span> {(d ?? ld)!.subject}
                    </p>
                    <div className="flex gap-2">
                      <CopyButton text={(d ?? ld)!.subject} label="Copy subject" />
                      <CopyButton text={(d ?? ld)!.body} label="Copy email" />
                    </div>
                  </div>
                  <pre className="mt-3 whitespace-pre-wrap font-sans text-sm leading-relaxed">{(d ?? ld)!.body}</pre>
                </div>
              )}
            </div>
          );
        })}
        {!prospects.length && <p className="text-sm text-muted">No prospects yet.</p>}
      </div>
    </div>
  );
}

export default function ProspectsPage(props: PageProps<"/admin/prospects">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <ProspectsInner {...props} />
    </Suspense>
  );
}
