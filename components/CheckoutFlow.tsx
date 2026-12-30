"use client";

import { useEffect, useRef, useState } from "react";
import { GUARANTEE } from "@/lib/guarantee";
import { IconCheck, IconChevron, IconClock, IconLock, IconPlus, IconX } from "@/components/app/icons";
import { IntentTag, Spinner, Stepper } from "@/components/app/checkout-parts";
import { FIX_PROMPTS, LICENSE_SESSION_KEY, OFFER } from "@/lib/offer-copy";
import { dollars, type LadderView } from "@/lib/ladder";
import { LadderTrack } from "@/components/LadderTrack";
import { HoldNotice, type HoldInfo } from "@/components/HoldNotice";
import { DealBanner } from "@/components/PhDeal";
import type { LaunchDeal } from "@/lib/promos";
import { useClock } from "@/components/Countdown";

type Tier = "snapshot" | "pro";
type Prompt = { text: string; intent: string };
type Draft = {
  id: string;
  token: string;
  /** The website the draft is for, as the server normalised it (a price hold applies only to its own website). */
  domain?: string;
  brandName: string;
  category: string;
  logo?: string;
  competitors: { name: string; domain: string }[];
  prompts: Prompt[];
};
/** A license key checked by the server (POST /api/license/lookup): this report runs on one of its credits. */
type AppliedLicense = { key: string; tier: Tier; remaining: number; total: number };
/** Prompts carry a stable key so editing or removing one never moves focus or text to another row. */
type Row = Prompt & { k: number };

const INCLUDED: Record<Tier, string[]> = {
  snapshot: [OFFER.snapshot, "Competitor share of voice and leaderboard", "Map of the pages AI cites", "Technical checks", "30/60/90-day fix plan"],
  pro: [
    OFFER.pro,
    "Outreach list: the cited pages that leave you out",
    "Fact-check of what AI says about you",
    "Fix kit: FAQ, comparison page, pitch emails",
    FIX_PROMPTS,
    "One free re-run with before/after comparison",
    "Everything in Snapshot",
  ],
};
/** Same list as the done-for-you section on /pricing. */
const DFY_INCLUDED = [
  `The full Pro Report: ${OFFER.pro}`,
  "Your comparison page and FAQ page, written from your own facts and ready to publish",
  "Personalised pitches to the editors of the top 5 pages AI cites in your category, with a follow-up",
  "A recorded walkthrough of your results and what to do next",
  "The free re-run between day 7 and day 60, so you can see what changed",
];
/** Questions shown before "Show all": enough to judge the quality without burying the order summary on a phone. */
const PREVIEW = 5;
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Rows rendered on the server are keyed by position (the same on the server and the client, so ids like q-0 hydrate
// cleanly); rows added or replaced later in the browser take keys from a counter that starts far above them.
let nextKey = 1_000_000;
const withKeys = (ps: Prompt[]): Row[] => ps.map((p) => ({ ...p, k: nextKey++ }));
const initialKeys = (ps: Prompt[]): Row[] => ps.map((p, i) => ({ ...p, k: i }));

export function CheckoutFlow(props: {
  initialTier: Tier;
  initialDfy?: boolean;
  dfyCents?: number;
  initialDomain: string;
  initialEmail?: string;
  /** A saved draft to reopen on step 2 (e.g. coming back from Stripe's "back" link). */
  initialDraft?: Draft;
  upgrade?: { id: string; token: string; creditCents: number };
  teaserId?: string;
  teaserToken?: string;
  maxPrompts: Record<Tier, number>;
  /** Live slot prices in cents (the server re-checks them at payment). */
  prices: { snapshot: number; pro: number; dfy: number };
  /** Server-signed proof of those prices: the server honours a shown price that has since gone up only with it. */
  priceTokens: { snapshot: string; pro: string; dfy: string };
  /** "7 left at $49, then $79" per product, only when true. */
  slotNotes?: { snapshot?: string | null; pro?: string | null; dfy?: string | null };
  /** The visitor opened a friend's invite link (wt_friend): step 2 asks the server whether the 20% applies. */
  friendInvite?: boolean;
  /** The 48-hour price hold of the free check this checkout came from (verified again by the server at payment). */
  hold?: HoldInfo & { domain: string };
  /** The early-buyer price ladder per product (real counts). */
  ladders?: Record<"snapshot" | "pro" | "dfy", LadderView>;
  /** How long this page's prices are honoured if the price moves up (PRICE_GRACE_MS), when the page has price tokens. */
  graceMinutes?: number | null;
  /** The Product Hunt launch deal, only while Stripe accepts the code (lib/promos.ts getLaunchDeal). */
  deal?: LaunchDeal | null;
  /** Came from /license ("Run a report with this license"): the key waits in sessionStorage, never in the URL. */
  licenseFromSession?: boolean;
}) {
  const [tier, setTier] = useState<Tier>(props.initialTier);
  const [domain, setDomain] = useState(props.initialDomain);
  const [email, setEmail] = useState(props.initialEmail ?? "");
  const [draft, setDraft] = useState<Draft | null>(props.initialDraft ?? null);
  const [prompts, setPrompts] = useState<Row[]>(() => initialKeys(props.initialDraft?.prompts ?? []));
  const [competitors, setCompetitors] = useState<Draft["competitors"]>(props.initialDraft?.competitors ?? []);
  const [rerun, setRerun] = useState(false);
  const [consent, setConsent] = useState(false);
  const [dfy, setDfy] = useState(!!props.initialDfy);
  const [busy, setBusy] = useState<null | "draft" | "pay">(null);
  const [error, setError] = useState<string | null>(null);
  const [newComp, setNewComp] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [payInView, setPayInView] = useState(true);
  const [editEmail, setEditEmail] = useState(false);
  // Friend discount, as quoted by the server for exactly these inputs (key), so the page total equals Stripe's.
  const [friend, setFriend] = useState<{ key: string; discountCents: number | null; note: string | null } | null>(null);
  // Coming from the free result with everything we need: skip step 1 and draft the questions straight away.
  const [auto, setAuto] = useState(() => !props.initialDraft && !props.upgrade && !!props.teaserId && !!props.teaserToken && !!props.initialDomain && !!props.initialEmail);
  const autoStarted = useRef(false);
  const now = useClock();
  const draftCtrl = useRef<AbortController | null>(null);
  // Report-credit license (lib/licenses): applied only once the server has checked the key.
  const [license, setLicense] = useState<AppliedLicense | null>(null);
  const [licOpen, setLicOpen] = useState(false);
  const [licKey, setLicKey] = useState("");
  const [licBusy, setLicBusy] = useState(false);
  const [licError, setLicError] = useState<string | null>(null);
  const [licNote, setLicNote] = useState<string | null>(null);

  /** Check a key with the server and, if it has reports left, run this report on it (its tier decides the report). */
  async function applyLicense(raw: string) {
    if (licBusy) return;
    setLicBusy(true);
    setLicError(null);
    setLicNote(null);
    const res = await fetch("/api/license/lookup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key: raw }) }).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    setLicBusy(false);
    if (!res || !data) return setLicError("We couldn't check the key. Please try again.");
    if (!res.ok) return setLicError(data.error ?? "That key didn't work.");
    const v = data.license as { tier: Tier; remaining: number; total: number; status: string };
    if (v.status !== "active") return setLicError("This license is no longer active (it was refunded).");
    if (v.remaining <= 0) return setLicError("There are no reports left on this license.");
    if (v.tier !== tier) setLicNote(`This is a ${v.tier === "pro" ? "Pro" : "Snapshot"} license, so this report is a ${v.tier === "pro" ? "Pro Report" : "Snapshot"} (${props.maxPrompts[v.tier]} questions).`);
    setTier(v.tier);
    setDfy(false);
    setRerun(false);
    setLicKey(data.key);
    setLicOpen(true);
    setLicense({ key: data.key, tier: v.tier, remaining: v.remaining, total: v.total });
  }
  function removeLicense() {
    setLicense(null);
    setLicNote(null);
    setLicOpen(false);
    try {
      sessionStorage.removeItem(LICENSE_SESSION_KEY);
    } catch {}
  }
  // Arriving from /license: pick the key up from this tab's sessionStorage.
  useEffect(() => {
    if (!props.licenseFromSession) return;
    let k: string | null = null;
    try {
      k = sessionStorage.getItem(LICENSE_SESSION_KEY);
    } catch {}
    if (!k) return;
    const key = k;
    const t = setTimeout(() => void applyLicense(key), 0);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival
  }, []);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const payRef = useRef<HTMLButtonElement>(null);
  const focusHeading = useRef(false);
  const focusRow = useRef<number | null>(null);

  // Step change: move focus to the new heading so keyboard and screen-reader users land on the new step.
  useEffect(() => {
    if (!focusHeading.current) return;
    focusHeading.current = false;
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [draft]);
  // Errors are announced (role=alert) and focused, so they're never off-screen behind the pay bar.
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  // Focus a question that was just added.
  useEffect(() => {
    if (focusRow.current === null) return;
    document.getElementById(`q-${focusRow.current}`)?.focus();
    focusRow.current = null;
  }, [prompts]);
  // Mobile pay bar: shown only while the real Pay button is off-screen.
  useEffect(() => {
    const el = payRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setPayInView(e.isIntersecting), { rootMargin: "0px 0px -16px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [draft]);

  const quoteTier = tier;
  const quoteDfy = dfy && tier === "pro" && !props.upgrade;
  const quoteKey = `${email.trim().toLowerCase()}|${quoteTier}|${quoteDfy ? 1 : 0}|${draft?.id ?? ""}`;
  const quotable = !!props.friendInvite && !!draft && !props.upgrade && !quoteDfy && !license && EMAIL_RE.test(email.trim());
  const quoting = quotable && friend?.key !== quoteKey;
  useEffect(() => {
    if (!quotable || !draft) return;
    const ctrl = new AbortController();
    const key = quoteKey;
    const t = setTimeout(async () => {
      const res = await fetch("/api/checkout/quote", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: ctrl.signal,
        body: JSON.stringify({ email: email.trim(), domain, tier: quoteTier, dfy: quoteDfy, upgrade: false, priceToken: props.priceTokens[quoteTier], teaserId: props.teaserId, teaserToken: props.teaserToken }),
      }).catch(() => null);
      const data = res?.ok ? await res.json().catch(() => null) : null;
      // A failed quote (network, rate limit) shows no discount; Pay re-checks on the server, and if the discount does
      // apply the server answers "price changed" with it, so the page shows the real total before Stripe opens.
      if (!ctrl.signal.aborted) setFriend({ key, discountCents: typeof data?.discountCents === "number" ? data.discountCents : null, note: data?.note ?? null });
    }, 350);
    return () => {
      clearTimeout(t);
      ctrl.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quoteKey, quotable]);

  async function prepare(e?: React.FormEvent) {
    e?.preventDefault();
    if (busy) return;
    setBusy("draft");
    setError(null);
    const ctrl = new AbortController();
    draftCtrl.current = ctrl;
    try {
      const res = await fetch("/api/draft", {
        method: "POST",
        signal: ctrl.signal,
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ tier, domain, email: email || undefined, teaserId: props.teaserId, teaserToken: props.teaserToken, upgradeFrom: props.upgrade?.id, upgradeToken: props.upgrade?.token }),
      });
      const data = await res.json().catch(() => ({ error: res.ok ? "Unexpected reply from the server." : `Something went wrong (error ${res.status}). Please try again.` }));
      if (!res.ok) throw new Error(data.error ?? "Something went wrong.");
      focusHeading.current = true;
      setDraft(data);
      // The one-step path is done: if the buyer goes back to step 1 ("Change website"), show the form, not the drafting card.
      setAuto(false);
      setPrompts(withKeys(data.prompts));
      setCompetitors(data.competitors);
      setShowAll(false);
    } catch (err) {
      if (!ctrl.signal.aborted) setError((err as Error).message);
      setAuto(false);
    } finally {
      if (draftCtrl.current === ctrl) draftCtrl.current = null;
      setBusy(null);
    }
  }

  useEffect(() => {
    if (!auto || autoStarted.current) return;
    autoStarted.current = true;
    void prepare();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, on arrival from the free result
  }, [auto]);

  /** Leave the one-step path: stop drafting and show step 1 with the site and email filled in. */
  function changeSite() {
    draftCtrl.current?.abort();
    setAuto(false);
  }

  async function pay(e: React.FormEvent) {
    e.preventDefault();
    if (!draft || busy || (quoting && !license)) return; // wait for the friend-discount quote, so the total shown is the total charged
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
          dfy: dfy && tier === "pro" && !props.upgrade && !license,
          rerun: rerun && tier === "snapshot" && !license,
          // Run it with a license credit instead of paying: the server checks and spends the credit.
          ...(license ? { licenseKey: license.key } : {}),
          upgradeFrom: props.upgrade?.id,
          upgradeToken: props.upgrade?.token,
          // Proof of the price this page showed: if the slot price moved up meanwhile, the server honours it for a short while.
          priceToken: withDfy ? props.priceTokens.dfy : props.priceTokens[tier],
          // The friend discount this page showed: the server refuses (409) if its own differs, so totals always match.
          friendCents,
          // The free check this came from: its price hold is checked and applied by the server, never taken from here.
          teaserId: props.teaserId,
          teaserToken: props.teaserToken,
          prompts: prompts
            .filter((p) => p.text.trim().length >= 5)
            .slice(0, props.maxPrompts[tier])
            .map((p) => ({ text: p.text, intent: p.intent })),
          competitors: competitors.filter((c) => c.name.trim()),
        }),
      });
      const data = await res.json().catch(() => ({ error: res.ok ? "Unexpected reply from the server." : `Something went wrong (error ${res.status}). Please try again.` }));
      if (res.status === 409 && data?.code === "price_changed" && data.friend) {
        // Show the total the server will charge (with or without the friend discount); the buyer presses Pay again.
        setFriend({ key: quoteKey, discountCents: typeof data.friend.discountCents === "number" ? data.friend.discountCents : null, note: data.friend.note ?? null });
      }
      if (license && ["license_used", "license_void", "license_unknown", "license_invalid"].includes(data?.code)) {
        setLicense(null);
        setLicOpen(true);
        setLicError(data.error);
      }
      if (!res.ok || !data.url) throw new Error(`${data.error ?? "Couldn't start checkout."}${data.detail ? ` (Stripe says: ${data.detail})` : ""}`);
      if (license) {
        try {
          sessionStorage.removeItem(LICENSE_SESSION_KEY);
        } catch {}
      }
      window.location.assign(data.url);
    } catch (err) {
      setError((err as Error).message);
      setBusy(null);
    }
  }

  function addCompetitor() {
    const v = newComp.trim();
    if (!v) return;
    const isDomain = /\.[a-z]{2,}$/i.test(v);
    setCompetitors([...competitors, { name: isDomain ? v.split(".")[0].replace(/^\w/, (x) => x.toUpperCase()) : v, domain: isDomain ? v : "" }]);
    setNewComp("");
  }

  function addQuestion() {
    const row = { text: "", intent: "recommendation", k: nextKey++ };
    focusRow.current = row.k;
    setShowAll(true);
    setPrompts([...prompts, row]);
  }

  const max = props.maxPrompts[tier];
  // A price hold from the free check applies to that website only, until its stored expiry, and only when it's lower than
  // today's price: the same rule the server applies at payment (lib/price-hold), so the total shown is the total charged.
  const hold = props.hold && !props.upgrade && (now == null || now < Date.parse(props.hold.expiresAt)) ? props.hold : null;
  const holdSite = !!hold && (draft ? draft.domain === hold.domain : domain.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/^www\./, "").replace(/\/.*$/, "") === hold.domain);
  const heldFor = (t: Tier) => (hold && holdSite && hold.cents[t] < props.prices[t] ? hold.cents[t] : null);
  const priceOf = (t: Tier) => heldFor(t) ?? props.prices[t];
  const PRICE: Record<Tier, number> = { snapshot: priceOf("snapshot") / 100, pro: priceOf("pro") / 100 };
  const credit = props.upgrade && tier === "pro" ? props.upgrade.creditCents / 100 : 0;
  const withDfy = dfy && tier === "pro" && !props.upgrade && !license;
  const dfyPrice = props.prices.dfy / 100;
  const friendCents = !withDfy && !props.upgrade && friend?.key === quoteKey && friend.discountCents ? friend.discountCents : 0;
  const totalCents = license ? 0 : withDfy ? props.prices.dfy : priceOf(tier) - friendCents + (rerun && tier === "snapshot" ? 3900 : 0) - Math.round(credit * 100);
  const total = dollars(totalCents).slice(1);
  const product = withDfy ? "Done-for-you" : props.upgrade ? "Pro Report upgrade" : tier === "pro" ? "Pro Report" : "Snapshot";

  const canChooseTier = !props.upgrade && !withDfy && !license;
  const licenseLine = license ? `${license.tier === "pro" ? "Pro" : "Snapshot"} license: ${license.remaining} of ${license.total} reports left, this one uses 1` : null;
  const busyAttr = (on: boolean) => ({ "aria-disabled": on || undefined });

  const tierPicker = (compact: boolean) => (
    <fieldset>
      <legend className={compact ? "text-sm font-medium" : "sr-only"}>Report</legend>
      <div className={`grid grid-cols-2 gap-2 ${compact ? "mt-2" : ""}`}>
        {(["snapshot", "pro"] as Tier[]).map((t) => (
          <label
            key={t}
            className={`relative cursor-pointer rounded-xl border bg-white text-left transition has-checked:border-foreground has-checked:ring-1 has-checked:ring-foreground has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-accent ${
              compact ? "border-line px-3 py-2.5" : "border-line p-4"
            } hover:border-stone-400`}
          >
            <input type="radio" name={compact ? "tier-2" : "tier"} value={t} checked={tier === t} onChange={() => setTier(t)} className="sr-only" />
            <span className="block text-sm font-medium">{t === "pro" ? "Pro Report" : "Snapshot"}</span>
            <span className={`block font-semibold tabular-nums ${compact ? "text-base" : "mt-1 text-2xl"}`}>
              ${PRICE[t]}
            </span>
            <span className="block text-xs text-muted">{props.maxPrompts[t]} questions</span>
            {!compact && props.slotNotes?.[t] && <span className="mt-1.5 block text-xs font-medium text-accent">{props.slotNotes[t]}</span>}
          </label>
        ))}
      </div>
    </fieldset>
  );

  /* ---------------- Step 1: your website ---------------- */
  if (!draft) {
    const included = withDfy ? DFY_INCLUDED : INCLUDED[tier];
    const siteError = !!error && /website|address|domain/i.test(error);
    return (
      <div className="mx-auto max-w-5xl px-5 pb-16 pt-8 sm:pt-12">
        <Stepper step={1} />
        <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12">
          <div className="min-w-0">
            <h1 ref={headingRef} tabIndex={-1} className="scroll-mt-24 text-3xl font-semibold tracking-tight text-balance outline-none sm:text-4xl">
              {withDfy ? "Done-for-you: we do the work" : props.upgrade ? "Upgrade to the Pro Report" : "Get your AI visibility report"}
            </h1>
            {withDfy ? (
              <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
                <span className="font-medium text-foreground">${dfyPrice} total, Pro Report included.</span> We run your Pro Report, then do the work it recommends within 7 days.
              </p>
            ) : props.upgrade ? (
              <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
                <span className="font-medium text-foreground">Your ${props.upgrade.creditCents / 100} Snapshot payment counts toward Pro.</span> Same competitors, {OFFER.proShort}.
              </p>
            ) : (
              <p className="mt-3 max-w-xl text-[15px] leading-relaxed text-muted">
                {license ? "Tell us the website, then check the questions we'll ask AI before the report runs on your license." : "Pick a report, tell us your site, then check the questions we'll ask AI before you pay."}
              </p>
            )}

            {canChooseTier && !auto && <div className="mt-6 max-w-md">{tierPicker(false)}</div>}

            {auto ? (
              <div className="card mt-6 max-w-xl p-5 sm:p-6" role="status" aria-live="polite">
                <p className="flex items-start gap-3 font-medium">
                  <Spinner className="mt-0.5 h-5 w-5 shrink-0" />
                  <span className="min-w-0 break-words">
                    Using your free check for {domain}… drafting your {props.maxPrompts[tier]} questions
                  </span>
                </p>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  This takes about 30 seconds. Next you&apos;ll see the questions and competitors we&apos;ll test, and can edit them before you pay.
                </p>
                <p className="mt-4 flex flex-wrap items-center gap-x-2 border-t border-line pt-4 text-sm text-muted">
                  <span className="min-w-0 break-words">
                    {domain} · {email}
                  </span>
                  <button type="button" className="btn-link min-h-11 px-1" onClick={changeSite}>
                    Change<span className="sr-only"> website or email</span>
                  </button>
                </p>
              </div>
            ) : (
            <form onSubmit={prepare} className="card mt-6 max-w-xl space-y-5 p-5 sm:p-6">
              <div>
                <label htmlFor="co-domain" className="field-label">
                  Your website
                </label>
                <input
                  id="co-domain"
                  className="input"
                  value={domain}
                  onChange={(e) => setDomain(e.target.value)}
                  placeholder="yourcompany.com"
                  required
                  inputMode="url"
                  autoComplete="url"
                  autoCapitalize="none"
                  spellCheck={false}
                  aria-invalid={siteError || undefined}
                  aria-describedby={siteError ? "co-error" : undefined}
                />
              </div>
              <div>
                <label htmlFor="co-email" className="field-label">
                  Email for the report
                </label>
                <input id="co-email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@company.com" required autoComplete="email" />
              </div>
              {error && (
                <p id="co-error" ref={errorRef} tabIndex={-1} role="alert" className="flex gap-2 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800 outline-none">
                  {error}
                </p>
              )}
              <div>
                <button className="btn-primary w-full sm:w-auto aria-disabled:cursor-wait aria-disabled:opacity-70" {...busyAttr(busy !== null)}>
                  {busy === "draft" ? (
                    <>
                      <Spinner /> Reading your site…
                    </>
                  ) : (
                    "Continue"
                  )}
                </button>
                <p className="mt-3 text-sm text-muted" aria-live="polite">
                  {busy === "draft"
                    ? "We're reading your site and drafting your buyers' questions. This takes about 30 seconds."
                    : withDfy
                      ? `Next: confirm your questions and competitors, then pay $${dfyPrice}.`
                      : license
                        ? "Next, you'll review the questions and competitors we'll test before the report runs."
                        : "Next, you'll review the questions and competitors we'll test before paying."}
                </p>
              </div>
            </form>
            )}
          </div>

          <aside className="lg:pt-2">
            <div className="card p-5 sm:p-6">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-base font-semibold">{withDfy ? "Done-for-you" : props.upgrade ? "Pro Report" : tier === "pro" ? "Pro Report" : "Snapshot"}</h2>
                <p className="font-semibold tabular-nums">
                  {license ? "1 report" : withDfy ? `$${dfyPrice}` : props.upgrade ? `$${PRICE.pro - credit}` : `$${PRICE[tier]}`}
                  {!withDfy && props.upgrade && credit > 0 && <span className="ml-1.5 text-sm font-normal text-muted line-through">${PRICE.pro}</span>}
                </p>
              </div>
              {(() => {
                const note = license ? null : withDfy ? props.slotNotes?.dfy : props.upgrade ? null : props.slotNotes?.[tier];
                return note ? <p className="mt-0.5 text-xs font-medium text-accent">{note}. The price is set when you pay.</p> : null;
              })()}
              {withDfy && <p className="mt-0.5 text-sm text-muted">Pro Report included · delivered within 7 days</p>}
              {license ? (
                <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-xs leading-relaxed text-emerald-900">
                  <span className="font-medium">Using your license: no payment.</span> {licenseLine}.
                </p>
              ) : (
                <>
                  {hold && holdSite && !withDfy && <HoldNotice hold={hold} note={false} className="mt-3" />}
                  <DealBanner deal={props.deal ?? null} className="mt-3" />
                </>
              )}
              {props.friendInvite && !withDfy && !props.upgrade && !license && (
                <p className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-xs leading-relaxed text-emerald-900">
                  You were invited by a friend: 20% off your first Snapshot or Pro Report, shown on the next step.
                </p>
              )}
              <ul className="mt-4 space-y-2.5 text-sm">
                {included.map((i) => (
                  <li key={i} className="flex gap-2.5">
                    <IconCheck className="mt-0.5 h-4 w-4 text-accent" />
                    <span>{i}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-5 border-t border-line pt-4 text-xs leading-relaxed text-muted">
                {license ? "Paid with one report from your license." : <>One-time payment, no subscription. {withDfy ? GUARANTEE.dfy : GUARANTEE.long}</>}
              </p>
              {withDfy && !props.upgrade && (
                <button type="button" className="btn-link mt-4 min-h-11 text-sm" onClick={() => setDfy(false)}>
                  Only want the report? Pro Report, ${PRICE.pro}
                </button>
              )}
            </div>
          </aside>
        </div>
      </div>
    );
  }

  /* ---------------- Step 2: review and pay ---------------- */
  // The price right now: a held price (with its real expiry), or the early-buyer ladder with the real counts. When the
  // last few slots at this price are going, say so, and say exactly how long this page's price is honoured
  // (PRICE_GRACE_MS, see lib/money.ts and lib/price-token.ts).
  const ladder = props.upgrade || license ? null : props.ladders?.[withDfy ? "dfy" : tier];
  const fewLeft = !!ladder && ladder.left != null && ladder.left <= 3 && !!props.graceMinutes;
  const priceNow = props.upgrade || license ? null : !withDfy && hold && holdSite ? (
    <HoldNotice hold={hold} note={false} className="mt-4" />
  ) : ladder ? (
    <div className="mt-4 rounded-lg border border-line px-3 pt-2.5 pb-3">
      <p className="text-xs font-medium text-muted">Early-buyer pricing</p>
      <LadderTrack v={ladder} heading={false} />
      {fewLeft && (
        <p className="mt-2 text-[13px] leading-snug font-medium text-foreground">
          Only {ladder.left} left at {dollars(ladder.priceCents)}. If they sell while you pay, you still get {dollars(ladder.priceCents)} for {props.graceMinutes} minutes after opening this page.
        </p>
      )}
    </div>
  ) : null;
  const active = prompts.slice(0, max);
  const visible = showAll ? active : active.slice(0, PREVIEW);
  const hidden = active.length - visible.length;
  const intents = Object.entries(
    active.reduce<Record<string, number>>((acc, p) => {
      acc[p.intent] = (acc[p.intent] ?? 0) + 1;
      return acc;
    }, {}),
  );
  const tooShort = (p: Row) => p.text.trim().length > 0 && p.text.trim().length < 5;
  const payLabel = license
    ? busy === "pay"
      ? "Starting your report…"
      : "Run my report with the license"
    : busy === "pay"
      ? "Starting secure checkout…"
      : quoting
        ? "Checking your friend discount…"
        : `Pay $${total} and run my report`;

  return (
    <div className="mx-auto max-w-6xl px-5 pb-32 pt-8 sm:pt-12 lg:pb-16">
      <form id="pay-form" onSubmit={pay} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start lg:gap-10">
        <div className="min-w-0 space-y-6">
          <div className="pb-2">
            <Stepper step={2} />
          </div>
          <div>
            <h1 ref={headingRef} tabIndex={-1} className="scroll-mt-24 text-3xl font-semibold tracking-tight text-balance outline-none sm:text-4xl">
              {withDfy ? "Done-for-you: review and pay" : license ? "Review and run" : "Review and pay"}
            </h1>
            <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">
              {withDfy && <span className="font-medium text-foreground">${dfyPrice} total, Pro Report included. </span>}
              These are the competitors and buyer questions we&apos;ll test for {draft.brandName}. Edit anything, or pay as it is.
            </p>
          </div>

          <div className="card flex items-center gap-3 p-4 sm:px-5">
            {draft.logo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={draft.logo} alt="" className="h-10 w-10 shrink-0 rounded-lg border border-line object-contain p-1" />
            ) : (
              <span aria-hidden className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-stone-100 text-sm font-semibold text-muted">
                {draft.brandName.slice(0, 1)}
              </span>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate font-medium">{draft.brandName}</p>
              <p className="truncate text-sm text-muted">
                {domain} · {draft.category}
              </p>
            </div>
            <button
              type="button"
              className="btn-link min-h-11 shrink-0 px-2 text-sm"
              onClick={() => {
                focusHeading.current = true;
                setError(null);
                setAuto(false);
                setDraft(null);
              }}
            >
              Change<span className="sr-only"> website</span>
            </button>
          </div>

          <section className="card p-5 sm:p-6" aria-labelledby="co-comp-h">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="co-comp-h" className="text-base font-semibold">
                Competitors we&apos;ll track
              </h2>
              <span className="text-sm tabular-nums text-muted">{competitors.length} of 15</span>
            </div>
            <p className="mt-1 text-sm text-muted">We&apos;ll also flag any other brand AI recommends often.</p>
            <ul className="mt-4 flex flex-wrap gap-2">
              {competitors.map((c, i) => (
                <li key={`${c.name}-${i}`} className="inline-flex items-center gap-1 rounded-full border border-line bg-white py-1 pl-3 pr-1 text-sm">
                  {c.name}
                  <button
                    type="button"
                    aria-label={`Remove ${c.name}`}
                    className="grid h-7 w-7 place-items-center rounded-full text-muted hover:bg-stone-100 hover:text-foreground"
                    onClick={() => setCompetitors(competitors.filter((_, j) => j !== i))}
                  >
                    <IconX className="h-3.5 w-3.5" />
                  </button>
                </li>
              ))}
            </ul>
            {competitors.length < 15 && (
              <div className="mt-4">
                <label htmlFor="co-newcomp" className="field-label">
                  Add a competitor
                </label>
                <div className="flex gap-2">
                  <input
                    id="co-newcomp"
                    className="input min-w-0 sm:max-w-xs"
                    value={newComp}
                    onChange={(e) => setNewComp(e.target.value)}
                    onKeyDown={(e) => {
                      // Enter adds the competitor instead of submitting the payment form.
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addCompetitor();
                      }
                    }}
                    placeholder="Name or domain"
                    autoCapitalize="none"
                  />
                  <button type="button" className="btn-ghost shrink-0" onClick={addCompetitor}>
                    Add
                  </button>
                </div>
              </div>
            )}
          </section>

          <section className="card p-5 sm:p-6" aria-labelledby="co-q-h">
            <div className="flex items-baseline justify-between gap-3">
              <h2 id="co-q-h" className="text-base font-semibold">
                Buyer questions we&apos;ll ask AI
              </h2>
              <span className="text-sm tabular-nums text-muted">
                {active.length} of {max}
              </span>
            </div>
            <p className="mt-1 text-sm text-muted">Drafted from your site. Edit any that don&apos;t sound like your buyers.</p>
            {intents.length > 1 && (
              <ul className="mt-3 flex flex-wrap gap-1.5" aria-label="Questions by type">
                {intents.map(([intent, n]) => (
                  <li key={intent}>
                    <IntentTag intent={intent} count={n} />
                  </li>
                ))}
              </ul>
            )}
            <ol id="co-questions" className="mt-5 space-y-4">
              {visible.map((p, i) => (
                <li key={p.k}>
                  <label htmlFor={`q-${p.k}`} className="flex items-center gap-2 text-xs text-muted">
                    <span className="font-mono tabular-nums" aria-hidden>
                      {String(i + 1).padStart(2, "0")}
                    </span>
                    <span className="sr-only">Question {i + 1}, </span>
                    <IntentTag intent={p.intent} />
                  </label>
                  <div className="mt-1.5 flex items-start gap-1">
                    <textarea
                      id={`q-${p.k}`}
                      rows={2}
                      maxLength={300}
                      className="input min-w-0 flex-1 resize-none py-2.5 leading-snug [field-sizing:content]"
                      value={p.text}
                      aria-invalid={tooShort(p) || undefined}
                      aria-describedby={tooShort(p) ? `q-${p.k}-hint` : undefined}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") e.preventDefault();
                      }}
                      onChange={(e) => setPrompts(prompts.map((x) => (x.k === p.k ? { ...x, text: e.target.value } : x)))}
                    />
                    <button
                      type="button"
                      aria-label={`Remove question ${i + 1}`}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-stone-100 hover:text-foreground"
                      onClick={() => setPrompts(prompts.filter((x) => x.k !== p.k))}
                    >
                      <IconX />
                    </button>
                  </div>
                  {tooShort(p) && (
                    <p id={`q-${p.k}-hint`} className="mt-1 text-xs text-amber-800">
                      Too short to ask. Questions under 5 characters are skipped.
                    </p>
                  )}
                </li>
              ))}
            </ol>
            <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
              {active.length > PREVIEW && (
                <button type="button" aria-expanded={showAll} aria-controls="co-questions" className="btn-ghost" onClick={() => setShowAll(!showAll)}>
                  {showAll ? "Show fewer" : `Show all ${active.length} questions`}
                  <IconChevron className={`h-4 w-4 transition-transform motion-reduce:transition-none ${showAll ? "rotate-180" : ""}`} />
                </button>
              )}
              {prompts.length < max && (
                <button type="button" className="btn-ghost" onClick={addQuestion}>
                  <IconPlus /> Add a question
                </button>
              )}
              {!showAll && hidden > 0 && (
                <span className="text-sm text-muted">
                  Showing {visible.length} of {active.length}
                </span>
              )}
            </div>
          </section>
        </div>

        <aside aria-labelledby="co-sum-h" className="lg:sticky lg:top-24 lg:max-h-[calc(100vh-7rem)] lg:overflow-y-auto lg:overscroll-contain lg:rounded-xl">
          <div className="card p-5 sm:p-6">
            <h2 id="co-sum-h" className="text-base font-semibold">
              Order summary
            </h2>

            {canChooseTier && <div className="mt-4">{tierPicker(true)}</div>}
            {priceNow}

            {licenseLine && (
              <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2.5 text-sm leading-relaxed text-emerald-900">
                <span className="font-medium">Paid with your license.</span> {licenseLine}.
              </p>
            )}
            {licNote && <p className="mt-2 text-xs leading-relaxed text-muted">{licNote}</p>}
            <div className={`mt-4 space-y-3 text-sm ${license ? "hidden" : ""}`}>
              {tier === "snapshot" ? (
                <label className="flex cursor-pointer items-start gap-3">
                  <input type="checkbox" checked={rerun} onChange={(e) => setRerun(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]" />
                  <span>
                    <span className="font-medium">Add a re-run with before/after comparison (+$39)</span>
                    <span className="mt-0.5 block text-xs leading-relaxed text-muted">Same questions, same engines. Run it any time from day 7 to day 60 and see exactly what changed after your fixes.</span>
                  </span>
                </label>
              ) : (
                <>
                  <p className="flex gap-2.5 text-muted">
                    <IconCheck className="mt-0.5 h-4 w-4 text-accent" />
                    <span>Includes one free re-run with before/after comparison (any time from day 7 to day 60).</span>
                  </p>
                  {!props.upgrade && (
                    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${dfy ? "border-foreground bg-stone-50" : "border-line"}`}>
                      <input type="checkbox" checked={dfy} onChange={(e) => setDfy(e.target.checked)} className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]" />
                      <span>
                        <span className="font-medium">Done-for-you: we do the work (${dfyPrice} total, Pro Report included)</span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-muted">
                          Within 7 days: your comparison page and FAQ written and ready to publish, personalised pitches to the editors of the top 5 pages AI cites (with a follow-up), and a
                          recorded walkthrough. Full refund if we miss the 7 days.
                        </span>
                      </span>
                    </label>
                  )}
                </>
              )}
              {tier === "snapshot" && !props.upgrade && (
                <p className="rounded-lg bg-surface-muted px-3 py-2.5 text-xs leading-relaxed text-muted">
                  <button type="button" className="font-medium text-foreground underline decoration-line-strong underline-offset-2 hover:decoration-foreground" onClick={() => setTier("pro")}>
                    Get the Pro Report instead for ${PRICE.pro - PRICE.snapshot} more
                  </button>
                  : 50 questions (we&apos;ll add 20 to yours), ChatGPT, Gemini and Perplexity asked 3 times each, live web answers on your top 10, the named pages to get onto with drafted pitches, a fact-check of
                  what AI says about you, the fix kit, and a free re-run.
                </p>
              )}
            </div>

            <dl className="mt-5 space-y-2 border-t border-line pt-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="min-w-0">
                  {product}
                  <span className="block truncate text-xs text-muted">{withDfy ? "Pro Report included" : `${max} questions · ${domain}`}</span>
                </dt>
                <dd className="tabular-nums">{license ? "1 license report" : `$${withDfy ? dfyPrice : PRICE[tier]}`}</dd>
              </div>
              {rerun && tier === "snapshot" && !license && (
                <div className="flex justify-between gap-3">
                  <dt>Re-run add-on</dt>
                  <dd className="tabular-nums">+$39</dd>
                </div>
              )}
              {friendCents > 0 && (
                <div className="flex justify-between gap-3 text-emerald-800">
                  <dt>Friend discount (20%)</dt>
                  <dd className="tabular-nums">−{dollars(friendCents)}</dd>
                </div>
              )}
              {credit > 0 && (
                <div className="flex justify-between gap-3 text-emerald-800">
                  <dt>Your Snapshot payment</dt>
                  <dd className="tabular-nums">−${credit}</dd>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-3 border-t border-line pt-3">
                <dt className="font-semibold">Total</dt>
                <dd className="text-2xl font-semibold tabular-nums">${total}</dd>
              </div>
            </dl>
            {friendCents > 0 && <p className="mt-2 text-xs text-muted">Promo codes can&apos;t be combined with the friend discount.</p>}
            {!license && <DealBanner deal={props.deal ?? null} className="mt-3" />}
            {!props.upgrade && (
              <div className="mt-3 text-sm">
                {license ? (
                  <button type="button" className="btn-link min-h-11 px-0 text-sm" onClick={removeLicense}>
                    Pay instead of using the license
                  </button>
                ) : !licOpen ? (
                  <button type="button" className="btn-link min-h-11 px-0 text-sm" aria-expanded={false} aria-controls="co-license" onClick={() => setLicOpen(true)}>
                    Have a license key?
                  </button>
                ) : (
                  <div id="co-license" className="rounded-lg border border-line p-3">
                    <label htmlFor="co-license-key" className="field-label">
                      License key
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="co-license-key"
                        className="input min-w-0 font-mono text-[15px]"
                        value={licKey}
                        onChange={(e) => setLicKey(e.target.value)}
                        onKeyDown={(e) => {
                          // Enter applies the key instead of submitting the payment form.
                          if (e.key === "Enter") {
                            e.preventDefault();
                            void applyLicense(licKey);
                          }
                        }}
                        placeholder="WTL-XXXX-XXXX-XXXX-XXXX"
                        autoComplete="off"
                        autoCapitalize="characters"
                        spellCheck={false}
                        aria-invalid={!!licError || undefined}
                        aria-describedby={licError ? "co-license-error" : undefined}
                      />
                      <button type="button" className="btn-ghost shrink-0 aria-disabled:opacity-70" aria-disabled={licBusy || undefined} onClick={() => void applyLicense(licKey)}>
                        {licBusy ? <Spinner /> : null}
                        Apply
                      </button>
                    </div>
                    {licError && (
                      <p id="co-license-error" role="alert" className="mt-2 text-xs text-red-800">
                        {licError}
                      </p>
                    )}
                  </div>
                )}
              </div>
            )}
            {!license && !friendCents && !quoting && friend?.key === quoteKey && friend.note && <p className="mt-2 text-xs text-muted">{friend.note}</p>}

            <div className="mt-5 space-y-4">
              {editEmail || !email ? (
                <div>
                  <label htmlFor="co-email-2" className="field-label">
                    Email for the report
                  </label>
                  <input id="co-email-2" className="input" type="email" value={email} onChange={(e) => {
                      setEmail(e.target.value);
                      setEditEmail(true);
                    }}
                    required
                    autoComplete="email"
                    autoFocus={editEmail}
                  />
                </div>
              ) : (
                <div className="text-sm">
                  <p className="text-muted">Report goes to</p>
                  <p className="flex items-center justify-between gap-2">
                    <span className="min-w-0 truncate font-medium" title={email}>
                      {email}
                    </span>
                    <button type="button" className="btn-link min-h-11 shrink-0 px-1" onClick={() => setEditEmail(true)}>
                      edit<span className="sr-only"> email</span>
                    </button>
                  </p>
                </div>
              )}
              <label className={`flex cursor-pointer items-start gap-2.5 text-xs leading-relaxed text-muted ${license ? "hidden" : ""}`}>
                <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-[var(--accent)]" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
                <span>Email me a link to my saved checkout if I don&apos;t finish (plus one reminder a day later), and occasional WhyThem news and price changes. Unsubscribe in one click.</span>
              </label>
              {error && (
                <p id="co-error" ref={errorRef} tabIndex={-1} role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800 outline-none">
                  {error}
                </p>
              )}
              <button ref={payRef} className="btn-primary w-full aria-disabled:cursor-wait aria-disabled:opacity-70" {...busyAttr(busy !== null || (quoting && !license))}>
                {busy === "pay" && <Spinner />}
                {payLabel}
              </button>
            </div>

            {license ? (
              <ul className="mt-5 space-y-2 text-xs leading-relaxed text-muted">
                <li className="flex gap-2">
                  <IconCheck className="mt-px h-3.5 w-3.5" />
                  <span>No payment: this report uses one report from your license. If it can&apos;t start, the report goes back on the license.</span>
                </li>
                <li className="flex gap-2">
                  <IconClock className="mt-px h-3.5 w-3.5" />
                  <span>You&apos;ll see your report being built live, and we&apos;ll email the link to the address above (usually about 10 minutes).</span>
                </li>
              </ul>
            ) : (
            <ul className="mt-5 space-y-2 text-xs leading-relaxed text-muted">
              <li className="flex gap-2">
                <IconLock className="mt-px h-3.5 w-3.5" />
                <span>Secure payment by Stripe. We never see your card details.</span>
              </li>
              <li className="flex gap-2">
                <IconCheck className="mt-px h-3.5 w-3.5" />
                <span>One-time payment, no subscription.</span>
              </li>
              <li className="flex gap-2">
                <IconCheck className="mt-px h-3.5 w-3.5" />
                <span>
                  {withDfy ? GUARANTEE.dfy : GUARANTEE.long}{" "}
                  <a href="/legal/refunds" className="underline underline-offset-2 hover:text-foreground" target="_blank">
                    Refund policy
                  </a>
                  .
                </span>
              </li>
              <li className="flex gap-2">
                <IconClock className="mt-px h-3.5 w-3.5" />
                <span>After payment you&apos;ll see your report being built live, and we&apos;ll email you the link (usually about 10 minutes).</span>
              </li>
            </ul>
            )}
          </div>
        </aside>
      </form>

      {/* Keep keyboard focus clear of the fixed pay bar on phones (WCAG 2.4.11). */}
      <style>{"@media (max-width: 1023px) { html { scroll-padding-bottom: 96px; } }"}</style>
      {/* Phones: total and Pay always within reach, without scrolling past every question. Hidden while the real Pay button is on screen. */}
      {!payInView && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 px-4 pt-3 pb-[max(12px,env(safe-area-inset-bottom))] shadow-[0_-4px_16px_rgba(20,22,26,0.06)] backdrop-blur lg:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs text-muted">{product}</p>
              <p className="text-lg font-semibold leading-tight tabular-nums">${total}</p>
            </div>
            <button type="submit" form="pay-form" className="btn-primary shrink-0 aria-disabled:cursor-wait aria-disabled:opacity-70" {...busyAttr(busy !== null)}>
              {busy === "pay" ? <Spinner /> : null}
              {busy === "pay" ? "Starting…" : license ? "Run with license" : `Pay $${total}`}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
