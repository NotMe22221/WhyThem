import { io } from "next/cache";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, gt, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getAgencySession } from "@/lib/session";
import { createReport, ensureShareToken, kickoff, track } from "@/lib/reports";
import { normalizeDomain } from "@/lib/domains";
import { appUrl } from "@/lib/env";
import { REFERRAL_RATE, ensureRefCode, referralTotals } from "@/lib/referrals";
import { CopyButton } from "@/components/report/CopyButton";
import { TIERS } from "@/lib/pipeline/presets";
import { AGENCY_TIERS, packCredits, type AgencyTier } from "@/lib/money";
import { startAgencyCheckout } from "@/lib/agency-checkout";
import { dollars } from "@/lib/ladder";
import { brandSetupDone, markBrandConfirmed } from "@/lib/agency-auth";
import { BrandSetup, type BrandValues } from "./BrandSetup";
import { RowActions, type RowLinks } from "./RowActions";
import { RerunButton } from "./RerunButton";
import { ClientSearch } from "./ClientSearch";
import { MAX_BULK, PLAN_VIEWER_LINKS, brandReady, kindLabel, parseDomains, shortDate, statusLabel } from "./labels";
import { clientEmail, linkedInDm, mailtoHref, outreachEmail, type CheckFacts, type Sender } from "./outreach";
import { loadDashboard } from "./data";
import { searchText, type Client, type ReportRow } from "./clients";
import { returnFailedRerunCredits, startAgencyRerun, type Eligibility } from "@/lib/agency-rerun";
import { clientViewUrl, viewLabel, type ViewStats } from "@/lib/report-views";

export const metadata: Metadata = { title: "Agency dashboard", robots: { index: false } };
// Reports started here run in after() on this request (the cron resumes any that stall); a Snapshot takes about 10 minutes.
export const maxDuration = 800;

type Kind = "snapshot" | "pro" | "teaser";
const CREDIT_COL = { snapshot: "creditsSnapshot", pro: "creditsPro", teaser: "creditsTeaser" } as const;

async function requireAgency() {
  await io();
  const id = await getAgencySession();
  if (!id) redirect("/agency/signin");
  const db = await getDb();
  const [a] = await db.select().from(schema.agencies).where(eq(schema.agencies.id, id));
  if (!a) redirect("/agency/signin");
  return a;
}

function brandFields(fd: FormData, a: Awaited<ReturnType<typeof requireAgency>>) {
  const str = (k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
  const color = str("primaryColor", 7);
  return {
    agencyName: str("agencyName", 80) ?? a.agencyName,
    logoUrl: str("logoUrl", 500),
    primaryColor: color && /^#[0-9a-f]{6}$/i.test(color) ? color : a.primaryColor,
    bookingUrl: str("bookingUrl", 500),
    contactEmail: str("contactEmail"),
    showPoweredBy: fd.get("showPoweredBy") === "on",
  };
}

async function saveSettings(fd: FormData) {
  "use server";
  const a = await requireAgency();
  const db = await getDb();
  await db.update(schema.agencies).set(brandFields(fd, a)).where(eq(schema.agencies.id, a.id));
  revalidatePath("/agency");
}

/** First-run setup: save the branding and unlock reports, once it names the agency and has a logo or booking link. */
async function confirmBrand(fd: FormData) {
  "use server";
  const a = await requireAgency();
  const v = brandFields(fd, a);
  const db = await getDb();
  await db.update(schema.agencies).set(v).where(eq(schema.agencies.id, a.id));
  if (!brandReady(v)) redirect("/agency?err=brand#setup");
  await markBrandConfirmed(a.id);
  revalidatePath("/agency");
  redirect("/agency?branded=1#run");
}

/** Spend one credit of this kind, atomically. False when none are left. */
async function spendCredit(agencyId: string, kind: Kind) {
  const db = await getDb();
  const col = schema.agencies[CREDIT_COL[kind]];
  const spent = await db
    .update(schema.agencies)
    .set({ [CREDIT_COL[kind]]: sql`${col} - 1` })
    .where(and(eq(schema.agencies.id, agencyId), gt(col, 0)))
    .returning({ id: schema.agencies.id });
  return spent.length > 0;
}

function whiteLabelOf(a: Awaited<ReturnType<typeof requireAgency>>) {
  return {
    agencyName: a.agencyName ?? undefined,
    logoUrl: a.logoUrl ?? undefined,
    primaryColor: a.primaryColor ?? undefined,
    bookingUrl: a.bookingUrl ?? undefined,
    contactEmail: a.contactEmail ?? undefined,
    showPoweredBy: a.showPoweredBy,
  };
}

async function runReport(fd: FormData) {
  "use server";
  const a = await requireAgency();
  if (!(await brandSetupDone(a.id))) redirect("/agency?err=brand#setup");
  const kind = (["snapshot", "pro", "teaser"].includes(String(fd.get("kind"))) ? fd.get("kind") : "snapshot") as Kind;
  const domain = normalizeDomain(String(fd.get("domain") ?? ""));
  if (!domain) redirect("/agency?err=domain");
  if (!(await spendCredit(a.id, kind))) redirect("/agency?err=credits");
  const r = await createReport({
    kind,
    domain,
    source: "agency",
    agencyId: a.id,
    email: String(fd.get("notify") ?? "").trim() || a.contactEmail,
    whiteLabel: whiteLabelOf(a),
  });
  await track("agency_report", { kind, domain }, r.id);
  await kickoff(r.id);
  revalidatePath("/agency");
  redirect("/agency?started=1");
}

/** Re-run a client's newest Snapshot or Pro for 1 credit of that kind (lib/agency-rerun re-checks everything). */
async function rerunReport(fd: FormData) {
  "use server";
  const a = await requireAgency();
  const res = await startAgencyRerun(a.id, String(fd.get("id") ?? ""), kickoff);
  revalidatePath("/agency");
  if (!res.ok) redirect(`/agency?err=rerun&why=${res.reason}#reports`);
  redirect("/agency?rerun=1#reports");
}

/** Prospecting: one quick check per pasted domain (up to 10), within the quick-check credits left. */
async function runQuickChecks(fd: FormData) {
  "use server";
  const a = await requireAgency();
  if (!(await brandSetupDone(a.id))) redirect("/agency?err=brand#setup");
  const { domains, invalid, over } = parseDomains(String(fd.get("domains") ?? "").slice(0, 5000), Math.min(MAX_BULK, a.creditsTeaser));
  if (!domains.length) redirect(`/agency?err=${a.creditsTeaser > 0 ? "domains" : "credits"}#prospects`);
  let started = 0;
  for (const domain of domains) {
    if (!(await spendCredit(a.id, "teaser"))) break;
    const r = await createReport({ kind: "teaser", domain, source: "agency", agencyId: a.id, email: null, whiteLabel: whiteLabelOf(a) });
    await track("agency_report", { kind: "teaser", domain, bulk: true }, r.id);
    await kickoff(r.id);
    started++;
  }
  revalidatePath("/agency");
  const skipped = over + domains.length - started;
  redirect(`/agency?checks=${started}${invalid.length ? `&invalid=${invalid.length}` : ""}${skipped ? `&over=${skipped}` : ""}#reports`);
}

/**
 * Buy more credits for THIS agency (UX-13). The agency is the one in the signed-in session, never a typed website,
 * so the credits can't land on another account (see the takeover fix in fulfillAgency).
 */
async function buyMore(fd: FormData) {
  "use server";
  const a = await requireAgency();
  const tier = String(fd.get("tier"));
  if (!(AGENCY_TIERS as readonly string[]).includes(tier)) redirect("/agency");
  if (!a.contactEmail) redirect("/agency?err=email#buy");
  const res = await startAgencyCheckout({ tier: tier as AgencyTier, email: a.contactEmail, agencyDomain: a.domain ?? "", topUpAgencyId: a.id });
  if (!("url" in res)) redirect("/agency?err=checkout#buy");
  redirect(res.url);
}

/** Pack line for the dashboard, from the same numbers fulfillAgency grants. */
function packLabel(tier: AgencyTier) {
  const c = packCredits(tier);
  const t = TIERS[tier];
  return {
    price: dollars(t.priceCents),
    each: dollars(Math.round(t.priceCents / t.credits)),
    includes: `${c.snapshot} Snapshot${c.pro ? ` + ${c.pro} Pro` : ""} + ${c.teaser} quick checks`,
  };
}

/** Delivery links for one report: tracked read-only links for the client, owner link only for the agency itself. */
async function rowLinks(r: ReportRow, facts: CheckFacts | null, sender: Sender): Promise<RowLinks> {
  const path = r.kind === "teaser" ? "t" : "r";
  const owner = `/${path}/${r.id}?t=${encodeURIComponent(r.token)}`;
  if (r.status !== "complete") return { owner };
  const share = await ensureShareToken(r);
  const client = clientViewUrl(appUrl, r.id, share);
  if (r.kind === "teaser") {
    if (!facts) return { owner, client };
    const mail = outreachEmail(facts, client, sender);
    return { owner, client, outreachEmail: `Subject: ${mail.subject}\n\n${mail.body}`, linkedInDm: linkedInDm(facts, client, sender) };
  }
  // Team plan link (read-only viewers can view the plan and tick tasks): /p/<id>?s=<shareToken>.
  const plan = PLAN_VIEWER_LINKS ? `${appUrl}/p/${r.id}?s=${encodeURIComponent(share)}` : undefined;
  const mail = clientEmail({ brand: facts?.brand ?? r.domain, kind: r.kind, clientLink: client, planLink: plan, sender });
  return { owner, client, ...(plan ? { plan } : {}), pdf: `/api/report/${r.id}/pdf?t=${encodeURIComponent(r.token)}`, emailClient: mailtoHref("", mail.subject, mail.body) };
}

const RERUN_ERR: Record<string, string> = {
  credits: "No credits left for that report type.",
  not_newest: "That report already has a newer run. Re-run the newest one.",
  too_early: "A re-run opens 7 days after a report finishes, so there's time for changes to show.",
  not_complete: "Only finished reports can be re-run.",
  kind: "Quick checks can't be re-run. Run a Snapshot or Pro instead.",
};

const NOTICE = "mt-6 rounded-lg p-3 text-sm";

async function AgencyDashboardInner(props: PageProps<"/agency">) {
  let a = await requireAgency();
  // A re-run that ended failed gives its credit back (once) before the credits are shown.
  if ((await returnFailedRerunCredits(a.id)) > 0) a = await requireAgency();
  const sp = await props.searchParams;
  const refCode = await ensureRefCode(a.id);
  const [ref] = await referralTotals(a.id);
  const refLink = `${appUrl}/?ref=${refCode}`;
  const d = await loadDashboard(a.id);
  const setupDone = d.rows.length > 0 || (await brandSetupDone(a.id));
  const sender: Sender = { agencyName: a.agencyName ?? a.domain ?? "", bookingUrl: a.bookingUrl, contactEmail: a.contactEmail };
  const links = new Map(await Promise.all(d.rows.map(async (r) => [r.id, await rowLinks(r, d.facts.get(r.id) ?? null, sender)] as const)));
  const left = { snapshot: a.creditsSnapshot, pro: a.creditsPro };
  const now = new Date();
  const brand: BrandValues = {
    agencyName: a.agencyName ?? "",
    logoUrl: a.logoUrl ?? "",
    primaryColor: a.primaryColor ?? "#111827",
    bookingUrl: a.bookingUrl ?? "",
    contactEmail: a.contactEmail ?? "",
    showPoweredBy: a.showPoweredBy,
  };
  const checks = Number(sp.checks ?? NaN);

  return (
    <div className="mx-auto max-w-5xl px-5 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="eyebrow">Agency dashboard</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight break-words">{a.agencyName}</h1>
        </div>
        <div className="flex gap-3 text-sm">
          <Credit label="Snapshot" n={a.creditsSnapshot} />
          <Credit label="Pro" n={a.creditsPro} />
          <Credit label="Quick checks" n={a.creditsTeaser} />
        </div>
      </div>

      {sp.err === "credits" && (
        <p role="alert" className={`${NOTICE} bg-red-50 text-red-800`}>
          No credits left for that report type.{" "}
          <a className="underline" href="#buy">
            Buy more reports
          </a>
          .
        </p>
      )}
      {sp.err === "checkout" && <p role="alert" className={`${NOTICE} bg-red-50 text-red-800`}>Couldn&apos;t open the payment page. Please try again in a moment.</p>}
      {sp.err === "email" && <p role="alert" className={`${NOTICE} bg-red-50 text-red-800`}>Add a contact email in the white-label settings below first, so we can send your receipt.</p>}
      {sp.err === "brand" && (
        <p role="alert" className={`${NOTICE} bg-red-50 text-red-800`}>
          Confirm your branding first: your agency name, and a logo or a booking link.
        </p>
      )}
      {sp.err === "domains" && <p role="alert" className={`${NOTICE} bg-red-50 text-red-800`}>None of those look like websites. Paste one domain per line, like client.com.</p>}
      {sp.topup && (
        <p role="status" className={`${NOTICE} bg-emerald-50 text-emerald-900`}>
          Thanks! Your new credits are added to {a.agencyName ?? "your account"} as soon as Stripe confirms the payment (usually a few seconds). Refresh to see them.
        </p>
      )}
      {sp.err === "domain" && <p role="alert" className={`${NOTICE} bg-red-50 text-red-800`}>That doesn&apos;t look like a valid website.</p>}
      {sp.err === "rerun" && (
        <p role="alert" className={`${NOTICE} bg-red-50 text-red-800`}>
          {RERUN_ERR[String(sp.why)] ?? "That report can't be re-run."}
          {sp.why === "credits" && (
            <>
              {" "}
              <a className="underline" href="#buy">
                Buy more reports
              </a>
              .
            </>
          )}
        </p>
      )}
      {sp.rerun && (
        <p role="status" className={`${NOTICE} bg-emerald-50 text-emerald-900`}>
          Re-run started: same questions and competitors, asked again on every engine. It&apos;s ready in about 10 minutes; the client&apos;s row then shows the change since the last run.
        </p>
      )}
      {sp.started && <p role="status" className={`${NOTICE} bg-emerald-50 text-emerald-900`}>Report started. It&apos;ll be ready in about 10 minutes and appears below.</p>}
      {sp.branded && <p role="status" className={`${NOTICE} bg-emerald-50 text-emerald-900`}>Branding saved. Every report you run now carries it.</p>}
      {checks >= 0 && (
        <p role="status" className={`${NOTICE} bg-emerald-50 text-emerald-900`}>
          {checks === 1 ? "1 quick check started" : `${checks} quick checks started`}. Each takes about a minute; the outreach messages appear on each row when it&apos;s ready.
          {sp.invalid ? ` ${sp.invalid} line${sp.invalid === "1" ? "" : "s"} didn't look like a website and ${sp.invalid === "1" ? "was" : "were"} skipped.` : ""}
          {sp.over ? ` ${sp.over} more didn't run: up to ${MAX_BULK} at a time, within your quick checks left.` : ""}
        </p>
      )}

      {!setupDone && (
        <section id="setup" className="card mt-8 scroll-mt-24 p-5 sm:p-6" aria-labelledby="setup-h">
          <p className="eyebrow">Step 1 of 2</p>
          <h2 id="setup-h" className="mt-1 text-xl font-semibold tracking-tight">
            Set up your brand
          </h2>
          <p className="mt-1 max-w-[65ch] text-sm text-muted">
            Your clients see this on every page, PDF and link preview. Each report keeps the branding it was run with, so confirm it before your first one.
          </p>
          <div className="mt-5">
            <BrandSetup initial={brand} action={confirmBrand} mode="setup" />
          </div>
        </section>
      )}

      <section id="run" className="card mt-6 scroll-mt-24 p-5 sm:p-6" aria-labelledby="run-h">
        {!setupDone && <p className="eyebrow">Step 2 of 2</p>}
        <h2 id="run-h" className="font-medium">
          Run a report
        </h2>
        <form action={runReport} className="mt-3">
          <fieldset disabled={!setupDone} className="grid gap-3 disabled:opacity-60 md:grid-cols-[1fr_180px_1fr_auto] md:items-end">
            <label className="text-sm">
              <span className="font-medium">Client website</span>
              <input name="domain" className="input mt-1" placeholder="client.com" required autoCapitalize="none" spellCheck={false} />
            </label>
            <label className="text-sm">
              <span className="font-medium">Report</span>
              <select name="kind" className="input mt-1">
                <option value="snapshot">Snapshot</option>
                <option value="pro" disabled={a.creditsPro <= 0}>
                  {a.creditsPro > 0 ? "Pro" : "Pro (0 left; the 25-pack includes 5)"}
                </option>
                <option value="teaser">Quick check</option>
              </select>
            </label>
            <label className="text-sm">
              <span className="font-medium">Email me when ready</span>
              <input name="notify" type="email" className="input mt-1" defaultValue={a.contactEmail ?? ""} />
            </label>
            <button className="btn-primary">Run report</button>
            <p className="text-xs text-muted md:col-span-4">
              {setupDone
                ? "The ready email has your owner links: use your own address, then send the client their link from the list below."
                : "Confirm your branding above to run your first report."}
            </p>
          </fieldset>
        </form>
      </section>

      <section id="prospects" className="card mt-6 scroll-mt-24 p-5 sm:p-6" aria-labelledby="prospects-h">
        <h2 id="prospects-h" className="font-medium">
          Quick checks for prospects
        </h2>
        <p className="mt-1 max-w-[70ch] text-sm text-muted">
          Paste up to {MAX_BULK} prospect websites, one per line. Each gets a white-label quick check (5 buyer questions on ChatGPT and Perplexity) and a ready-to-send
          outreach email and LinkedIn message with its real numbers. You have {a.creditsTeaser} quick check{a.creditsTeaser === 1 ? "" : "s"} left.
        </p>
        <form action={runQuickChecks} className="mt-3">
          <fieldset disabled={!setupDone || a.creditsTeaser <= 0} className="grid gap-3 disabled:opacity-60 sm:grid-cols-[1fr_auto] sm:items-end">
            <label className="text-sm">
              <span className="sr-only">Prospect websites, one per line</span>
              <textarea name="domains" rows={4} className="input min-h-28 py-2" placeholder={"prospect-one.com\nprospect-two.com"} autoCapitalize="none" spellCheck={false} required />
            </label>
            <button className="btn-primary">Run quick checks</button>
          </fieldset>
        </form>
      </section>

      <section id="reports" className="card mt-6 scroll-mt-24" aria-labelledby="reports-h">
        <div className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-4 sm:px-6">
          <h2 id="reports-h" className="mr-auto font-medium">
            Clients
          </h2>
          {d.clients.length > 1 && <ClientSearch total={d.clients.length} listId="client-list" />}
          {d.clients.length > 0 && (
            <a className="inline-flex min-h-9 items-center rounded-lg border border-line bg-white px-3 text-xs font-medium hover:border-foreground" href="/agency/clients.csv" download>
              Export CSV
            </a>
          )}
        </div>
        {d.clients.length ? (
          <ul id="client-list">
            {d.clients.map((c) => (
              <ClientRow key={c.domain} c={c} d={d} links={links} left={left} now={now} />
            ))}
          </ul>
        ) : (
          <p className="p-5 text-sm text-muted sm:px-6">No reports yet. {setupDone ? "Run your first one above." : "Set up your brand, then run your first one."}</p>
        )}
        {d.clients.length > 0 && (
          <p className="border-t border-line px-5 py-3 text-xs text-muted sm:px-6">
            Views count when someone opens a client link (Copy client link, Email to client) in a browser. Link previews and repeat opens within 30 minutes don&apos;t count, and
            your own clicks while signed in here don&apos;t either.
          </p>
        )}
      </section>

      <section id="buy" className="card mt-6 scroll-mt-24 p-6">
        <p className="font-medium">Buy more reports for {a.agencyName ?? a.domain ?? "your agency"}</p>
        <p className="mt-1 text-sm text-muted">Credits are added to this account. One-time payment, no subscription. Unused credits are refundable within 14 days.</p>
        <form action={buyMore} className="mt-4 grid gap-3 sm:grid-cols-3">
          {AGENCY_TIERS.map((t) => {
            const l = packLabel(t);
            return (
              <button key={t} name="tier" value={t} className="rounded-xl border border-line p-4 text-left hover:border-foreground">
                <span className="block text-lg font-semibold">{l.price}</span>
                <span className="block text-sm">{l.includes}</span>
                <span className="mt-1 block text-xs text-muted">{l.each} per Snapshot</span>
              </button>
            );
          })}
        </form>
      </section>

      <div className="card mt-6 p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="font-medium">Earn {Math.round(REFERRAL_RATE * 100)}% on every referral</p>
            <p className="mt-1 max-w-xl text-sm text-muted">
              Share your link. When someone buys any WhyThem report or pack within 30 days of clicking it, you earn {Math.round(REFERRAL_RATE * 100)}% of what they paid. Paid out monthly
              after the refund window. Refunded orders don&apos;t count.
            </p>
          </div>
          <div className="text-right text-sm">
            <p className="text-2xl font-semibold">${(ref?.usd ?? 0).toFixed(2)}</p>
            <p className="text-muted">earned from {ref?.sales ?? 0} sale{ref?.sales === 1 ? "" : "s"}</p>
          </div>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <code className="max-w-full rounded-lg border border-line bg-stone-50 px-3 py-2 text-sm break-all">{refLink}</code>
          <CopyButton text={refLink} label="Copy link" />
        </div>
      </div>

      {setupDone && (
        <details id="settings" className="card mt-6 p-6">
          <summary className="cursor-pointer font-medium">White-label settings</summary>
          <div className="mt-4">
            <BrandSetup initial={brand} action={saveSettings} mode="settings" />
          </div>
        </details>
      )}
    </div>
  );
}

type Data = Awaited<ReturnType<typeof loadDashboard>>;
const ownerOnly = (r: ReportRow): RowLinks => ({ owner: `/${r.kind === "teaser" ? "t" : "r"}/${r.id}?t=${encodeURIComponent(r.token)}` });

function Status({ r }: { r: ReportRow }) {
  return <span className={r.status === "complete" ? "text-emerald-700" : r.status === "failed" ? "text-red-700" : undefined}>{statusLabel(r.status)}</span>;
}

/** "Re-run (1 Pro credit)" for the newest finished run of a chain, from day 7; the date it opens before that. */
function Rerun({ r, el, left }: { r: ReportRow; el?: Eligibility; left: { snapshot: number; pro: number } }) {
  if (!el) return null;
  if (el.ok) return <RerunButton id={r.id} credit={el.credit} left={left[el.credit]} action={rerunReport} />;
  if (el.reason === "too_early" && el.availableFrom) return <span className="inline-flex min-h-9 items-center text-xs text-muted">Re-run from {shortDate(el.availableFrom)}</span>;
  return null;
}

function TrendLine({ c }: { c: Client }) {
  if (!c.trend && !c.history.length) return null;
  const tone = c.trend?.clear ? (c.trend.points > 0 ? "text-emerald-700" : "text-red-700") : "text-muted";
  return (
    <p className="mt-0.5 text-sm">
      {c.trend && <span className={tone}>{c.trend.line}</span>}
      {c.trend && c.history.length > 1 && <span className="text-muted"> · </span>}
      {c.history.length > 1 && <span className="text-muted tabular-nums">Score {c.history.join(" → ")}</span>}
    </p>
  );
}

/** One client: the latest report with its delivery actions, the trend within its re-run chain, views, then older reports. */
function ClientRow({ c, d, links, left, now }: { c: Client; d: Data; links: Map<string, RowLinks>; left: { snapshot: number; pro: number }; now: Date }) {
  const head = c.latest;
  // Deliver the newest finished report (a re-run that's still building keeps the previous one sendable).
  const deliver = c.latestDone ?? head;
  const f = d.facts.get(deliver.id) ?? null;
  const older = c.reports.slice(1);
  return (
    <li data-client={searchText(c)} className="border-b border-line/60 px-5 py-4 last:border-0 sm:px-6">
      <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between lg:gap-6">
        <div className="min-w-0">
          <p className="font-medium break-words">{c.brand.toLowerCase() !== c.domain ? `${c.brand} · ${c.domain}` : c.domain}</p>
          <p className="mt-0.5 text-sm text-muted">
            {kindLabel(head.kind)}
            {head.source === "rerun" ? " re-run" : ""} · <Status r={head} />
            {head.status === "complete" && head.score != null ? ` · Score ${head.score}` : ""} · {shortDate(head.createdAt, now)}
            {c.reports.length > 1 ? ` · ${c.reports.length} reports` : ""}
          </p>
          <TrendLine c={c} />
          {deliver.kind === "teaser" && f && (
            <p className="mt-0.5 text-xs text-muted">
              {f.brand} in {f.mentioned} of {f.answers} answers{f.rival ? `; ${f.rival.name} in ${f.rival.mentioned}` : ""}
            </p>
          )}
          {c.latestDone && (
            <p className={`mt-0.5 text-xs ${c.views.n ? "text-foreground" : "text-muted"}`}>
              {viewLabel(c.views as ViewStats, now)}
            </p>
          )}
        </div>
        <RowActions className="lg:max-w-[460px] lg:justify-end" links={links.get(deliver.id) ?? ownerOnly(deliver)}>
          <Rerun r={deliver} el={d.rerun.get(deliver.id)} left={left} />
        </RowActions>
      </div>
      {older.length > 0 && (
        <details className="mt-3 rounded-lg border border-line/70 bg-stone-50/60">
          <summary className="flex min-h-10 cursor-pointer items-center px-3 text-sm font-medium">
            {older.length === 1 ? "1 earlier report" : `${older.length} earlier reports`}
          </summary>
          <ul className="border-t border-line/70">
            {older.map((r) => (
              <li key={r.id} className="flex flex-col gap-2 border-b border-line/50 px-3 py-3 last:border-0 lg:flex-row lg:items-center lg:justify-between">
                <div className="min-w-0 text-sm">
                  <p>
                    {kindLabel(r.kind)}
                    {r.source === "rerun" ? " re-run" : ""} · <Status r={r} />
                    {r.status === "complete" && r.score != null ? ` · Score ${r.score}` : ""} · {shortDate(r.createdAt, now)}
                  </p>
                  {d.trends.get(r.id) && <p className="text-xs text-muted">{d.trends.get(r.id)!.line}</p>}
                  {r.status === "complete" && <p className="text-xs text-muted">{viewLabel(d.views.get(r.id), now)}</p>}
                </div>
                <RowActions links={links.get(r.id) ?? ownerOnly(r)}>{r.id !== deliver.id && <Rerun r={r} el={d.rerun.get(r.id)} left={left} />}</RowActions>
              </li>
            ))}
          </ul>
        </details>
      )}
    </li>
  );
}

function Credit({ label, n }: { label: string; n: number }) {
  return (
    <div className="card px-4 py-2 text-center">
      <p className="text-xl font-semibold">{n}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

export default function AgencyDashboard(props: PageProps<"/agency">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <AgencyDashboardInner {...props} />
    </Suspense>
  );
}
