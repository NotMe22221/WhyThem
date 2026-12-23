"use client";

import { useState } from "react";
import { GUARANTEE } from "@/lib/guarantee";

type Tier = "snapshot" | "pro";
type Draft = {
  id: string;
  token: string;
  brandName: string;
  category: string;
  logo?: string;
  competitors: { name: string; domain: string }[];
  prompts: { text: string; intent: string }[];
};

const LIST: Record<Tier, number> = { snapshot: 49, pro: 149 };
const INCLUDED: Record<Tier, string[]> = {
  snapshot: ["30 buyer questions × 5 AI engines", "Competitor share of voice and leaderboard", "Map of the pages AI cites", "Technical checks", "30/60/90-day fix plan"],
  pro: [
    "50 buyer questions × 6 engines (ChatGPT, Gemini and Perplexity asked 3 times each)",
    "Outreach list: the cited pages that leave you out",
    "Fact-check of what AI says about you",
    "Fix kit: FAQ, comparison page, pitch emails",
    "One free re-run with before/after comparison",
    "Everything in Snapshot",
  ],
};

export function CheckoutFlow(props: {
  initialTier: Tier;
  initialDfy?: boolean;
  dfyCents?: number;
  initialDomain: string;
  initialEmail?: string;
  upgrade?: { id: string; token: string; creditCents: number };
  teaserId?: string;
  teaserToken?: string;
  maxPrompts: Record<Tier, number>;
  proCents: number;
  launchLabel?: string;
}) {
  const [tier, setTier] = useState<Tier>(props.initialTier);
  const [domain, setDomain] = useState(props.initialDomain);
  const [email, setEmail] = useState(props.initialEmail ?? "");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [prompts, setPrompts] = useState<Draft["prompts"]>([]);
  const [competitors, setCompetitors] = useState<Draft["competitors"]>([]);
  const [rerun, setRerun] = useState(false);
  const [consent, setConsent] = useState(false);
  const [dfy, setDfy] = useState(!!props.initialDfy);
  const [busy, setBusy] = useState<null | "draft" | "pay">(null);
  const [error, setError] = useState<string | null>(null);
  const [newComp, setNewComp] = useState("");

  async function prepare(e: React.FormEvent) {
    e.preventDefault();
    setBusy("draft");
    setError(null);
    try {
      const res = await fetch("/api/draft", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tier, domain, email: email || undefined, teaserId: props.teaserId, teaserToken: props.teaserToken, upgradeFrom: props.upgrade?.id, upgradeToken: props.upgrade?.token }),
      });
      const data = await res.json().catch(() => ({ error: res.ok ? "Unexpected reply from the server." : `Something went wrong (error ${res.status}). Please try again.` }));
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      setDraft(data);
      setPrompts(data.prompts);
      setCompetitors(data.competitors);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    setBusy("pay");
    setError(null);
    try {
      const res = await fetch("/api/checkout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          tier,
          reportId: draft.id,
          token: draft.token,
          email,
          consent,
          dfy: dfy && tier === "pro" && !props.upgrade,
          rerun: rerun && tier === "snapshot",
          upgradeFrom: props.upgrade?.id,
          upgradeToken: props.upgrade?.token,
          prompts: prompts.filter((p) => p.text.trim().length >= 5).slice(0, props.maxPrompts[tier]),
          competitors: competitors.filter((c) => c.name.trim()),
        }),
      });
      const data = await res.json().catch(() => ({ error: res.ok ? "Unexpected reply from the server." : `Something went wrong (error ${res.status}). Please try again.` }));
      if (!res.ok || !data.url) throw new Error(`${data.error ?? "Couldn't start checkout."}${data.detail ? ` (Stripe says: ${data.detail})` : ""}`);
      window.location.href = data.url;
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  const max = props.maxPrompts[tier];
  const PRICE: Record<Tier, number> = { snapshot: 49, pro: props.proCents / 100 };
  const credit = props.upgrade && tier === "pro" ? props.upgrade.creditCents / 100 : 0;
  const withDfy = dfy && tier === "pro" && !props.upgrade;
  const total = withDfy ? (props.dfyCents ?? 49000) / 100 : PRICE[tier] + (rerun && tier === "snapshot" ? 39 : 0) - credit;

  return (
    <div className="mx-auto max-w-4xl px-5 py-14">
      <p className="eyebrow">Step {draft ? 2 : 1} of 2</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">
        {draft ? `Review your report setup for ${draft.brandName}` : props.upgrade ? "Upgrade to the Pro Report" : "Get your AI visibility report"}
      </h1>
      {props.upgrade && (
        <p className="mt-2 text-sm text-emerald-800">Your ${props.upgrade.creditCents / 100} Snapshot payment counts toward Pro. Same competitors, 50 questions, 6 engines.</p>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3 sm:max-w-md">
        {(props.upgrade ? (["pro"] as Tier[]) : (["snapshot", "pro"] as Tier[])).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTier(t)}
            aria-pressed={tier === t}
            className={`card p-4 text-left ${tier === t ? "ring-2 ring-accent" : ""}`}
          >
            <p className="text-sm font-medium">{t === "pro" ? "Pro Report" : "Snapshot"}</p>
            <p className="text-2xl font-semibold">
              {props.upgrade && t === "pro" ? (
                <>
                  ${PRICE[t] - props.upgrade.creditCents / 100} <span className="text-sm font-normal text-muted line-through">${PRICE[t]}</span>
                </>
              ) : (
                <>
                  ${PRICE[t]}
                  {PRICE[t] < LIST[t] && <span className="ml-2 text-sm font-normal text-muted line-through">${LIST[t]}</span>}
                </>
              )}
            </p>
            <p className="text-xs text-muted">{props.maxPrompts[t]} questions</p>
            {t === "pro" && props.launchLabel && <p className="mt-1 text-xs font-medium text-accent">Launch price until {props.launchLabel}</p>}
          </button>
        ))}
      </div>

      <ul className="mt-4 grid gap-1.5 text-sm sm:max-w-md">
        {INCLUDED[tier].map((i) => (
          <li key={i} className="flex gap-2">
            <span className="text-accent" aria-hidden>
              ✓
            </span>
            {i}
          </li>
        ))}
      </ul>

      {!draft ? (
        <form onSubmit={prepare} className="card mt-8 space-y-4 p-6">
          <label className="block text-sm">
            <span className="font-medium">Your website</span>
            <input className="input mt-1" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="yourcompany.com" required inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false} />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Email for the report</span>
            <input className="input mt-1" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required autoComplete="email" />
          </label>
          <button className="btn-primary" disabled={busy !== null}>
            {busy === "draft" ? "Reading your site and drafting buyer questions… (~30s)" : "Continue"}
          </button>
          <p className="text-xs text-muted">Next, you&apos;ll review the questions and competitors we&apos;ll test before paying.</p>
        </form>
      ) : (
        <form onSubmit={pay} className="mt-8 space-y-8">
          <div className="card p-6">
            <div className="flex items-center gap-3">
              {draft.logo && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={draft.logo} alt="" className="h-9 w-9 rounded-md border border-line object-contain p-1" />
              )}
              <div>
                <p className="font-medium">{draft.brandName}</p>
                <p className="text-xs text-muted">{draft.category}</p>
              </div>
            </div>
          </div>

          <div className="card p-6">
            <h2 className="font-semibold">Competitors we&apos;ll track</h2>
            <p className="mt-1 text-xs text-muted">We&apos;ll also flag any other brand AI recommends often.</p>
            <div className="mt-4 flex flex-wrap gap-2">
              {competitors.map((c, i) => (
                <span key={i} className="inline-flex items-center gap-2 rounded-full border border-line px-3 py-1 text-sm">
                  {c.name}
                  <button type="button" aria-label={`Remove ${c.name}`} className="text-muted hover:text-foreground" onClick={() => setCompetitors(competitors.filter((_, j) => j !== i))}>
                    ×
                  </button>
                </span>
              ))}
            </div>
            {competitors.length < 15 && (
              <div className="mt-3 flex gap-2">
                <input className="input max-w-xs" value={newComp} onChange={(e) => setNewComp(e.target.value)} placeholder="Add a competitor (name or domain)" />
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => {
                    const v = newComp.trim();
                    if (!v) return;
                    const isDomain = /\.[a-z]{2,}$/i.test(v);
                    setCompetitors([...competitors, { name: isDomain ? v.split(".")[0].replace(/^\w/, (x) => x.toUpperCase()) : v, domain: isDomain ? v : "" }]);
                    setNewComp("");
                  }}
                >
                  Add
                </button>
              </div>
            )}
          </div>

          <div className="card p-6">
            <h2 className="font-semibold">
              Buyer questions we&apos;ll ask AI <span className="text-sm font-normal text-muted">({Math.min(prompts.length, max)} of {max})</span>
            </h2>
            <p className="mt-1 text-xs text-muted">Edit anything that doesn&apos;t sound like your buyers.</p>
            <ol className="mt-4 space-y-2">
              {prompts.slice(0, max).map((p, i) => (
                <li key={i} className="flex items-center gap-2">
                  <span className="w-6 text-right font-mono text-xs text-muted">{i + 1}</span>
                  <input
                    className="input"
                    value={p.text}
                    onChange={(e) => setPrompts(prompts.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))}
                  />
                  <span className="hidden w-24 text-[10px] uppercase tracking-wide text-muted sm:block">{p.intent}</span>
                  <button type="button" aria-label="Remove question" className="text-muted hover:text-foreground" onClick={() => setPrompts(prompts.filter((_, j) => j !== i))}>
                    ×
                  </button>
                </li>
              ))}
            </ol>
            {prompts.length < max && (
              <button type="button" className="btn-ghost mt-3" onClick={() => setPrompts([...prompts, { text: "", intent: "recommendation" }])}>
                Add a question
              </button>
            )}
          </div>

          <div className="card space-y-4 p-6">
            {tier === "snapshot" ? (
              <label className="flex items-start gap-3 text-sm">
                <input type="checkbox" checked={rerun} onChange={(e) => setRerun(e.target.checked)} className="mt-1" />
                <span>
                  <span className="font-medium">Add a re-run with before/after comparison (+$39)</span>
                  <span className="block text-xs text-muted">Same questions, same engines. Run it any time from day 7 to day 60 and see exactly what changed after your fixes.</span>
                </span>
              </label>
            ) : (
              <>
                <p className="text-sm text-muted">Includes one free re-run with before/after comparison (any time from day 7 to day 60).</p>
                {!props.upgrade && (
                  <label className="flex items-start gap-3 text-sm">
                    <input type="checkbox" checked={dfy} onChange={(e) => setDfy(e.target.checked)} className="mt-1" />
                    <span>
                      <span className="font-medium">Done-for-you: we do the work (${(props.dfyCents ?? 49000) / 100} total, Pro Report included)</span>
                      <span className="block text-xs text-muted">
                        Within 7 days: your comparison page and FAQ written and ready to publish, personalised pitches to the editors of the top 5 pages AI cites
                        (with a follow-up), and a recorded walkthrough. Full refund if we miss the 7 days.
                      </span>
                    </span>
                  </label>
                )}
              </>
            )}
            {tier === "snapshot" && !props.upgrade && (
              <div className="rounded-xl border border-accent/40 bg-emerald-50/60 p-4 text-sm">
                <p className="font-medium">Get the Pro Report instead for ${PRICE.pro - PRICE.snapshot} more</p>
                <p className="mt-1 text-xs text-muted">
                  50 questions (we&apos;ll add 20 to yours), a 6th engine, ChatGPT, Gemini and Perplexity asked 3 times each, the named pages to get onto with drafted pitches, a fact-check of what AI says
                  about you, the fix kit, and a free re-run.
                </p>
                <button type="button" className="btn-ghost mt-3" onClick={() => setTier("pro")}>
                  Switch to Pro
                </button>
              </div>
            )}
            <label className="block text-sm">
              <span className="font-medium">Email for the report</span>
              <input className="input mt-1" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </label>
            <label className="flex items-start gap-2 text-xs text-muted">
              <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
              <span>Email me a link to finish if I don&apos;t complete checkout, plus a few tips. Unsubscribe in one click.</span>
            </label>
            <button className="btn-primary w-full sm:w-auto" disabled={busy !== null}>
              {busy === "pay" ? "Starting checkout…" : `Pay $${total} and run my report`}
            </button>
            <ul className="space-y-1 text-xs text-muted">
              <li>🔒 Secure payment by Stripe. We never see your card details.</li>
              <li>One-time payment, no subscription.</li>
              <li>
                {withDfy ? GUARANTEE.dfy : GUARANTEE.long}{" "}
                <a href="/legal/refunds" className="underline" target="_blank">
                  Refund policy
                </a>
                .
              </li>
              <li>After payment you&apos;ll see your report being built live, and we&apos;ll email you the link (usually about 10 minutes).</li>
            </ul>
          </div>
        </form>
      )}
      {error && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {error}
        </p>
      )}
    </div>
  );
}
