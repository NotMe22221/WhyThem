import { nowMs } from "@/lib/time";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import type { Metadata } from "next";
import { headers } from "next/headers";
import type { NextRequest } from "next/server";
import { redirect } from "next/navigation";
import { desc, eq, inArray, sql } from "drizzle-orm";
import { io } from "next/cache";
import { getDb, schema } from "@/lib/db";
import { env } from "@/lib/env";
import { adminPasswordOk, isAdmin, setAdminSession, signingReady } from "@/lib/session";
import { createReport, kickoff } from "@/lib/reports";
import { clientKey } from "@/lib/guards";
import { adminLoginAttempt } from "@/lib/admin-login";
import { referralTotals } from "@/lib/referrals";
import { allRewards } from "@/lib/friend-referral";
import { profitSummary } from "@/lib/export";
import { normalizeDomain } from "@/lib/domains";
import { engineCoverage } from "@/lib/analysis/coverage";
import { getSampleView } from "@/app/sample/sample-data";
import { handFollowUpLeads, markHandFollowUp } from "@/lib/nurture";
import { POSTAL_ADDRESS } from "@/lib/site";
import { DRIFT_ALARM, TARGET_MARGIN, costDrift, marginSummary, moneyBack, type MarginOrder } from "@/lib/margin";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

async function makeSample(fd: FormData) {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  const domain = normalizeDomain(String(fd.get("domain") ?? ""));
  if (!domain) redirect("/admin?sample=invalid");
  const r = await createReport({ kind: "pro", domain, source: "sample", status: "queued" });
  await kickoff(r.id);
  redirect(`/r/${r.id}?t=${r.accessToken}`);
}

async function setDfyStatus(fd: FormData) {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  const status = String(fd.get("status"));
  if (!["new", "in_progress", "delivered"].includes(status)) return;
  const db = await getDb();
  const id = String(fd.get("id"));
  const [o] = await db.select().from(schema.orders).where(eq(schema.orders.id, id));
  if (!o || o.tier !== "dfy") return;
  const meta = (o.metadata ?? {}) as Record<string, unknown>;
  const dfy = { ...((meta.dfy as Record<string, unknown>) ?? {}), status, ...(status === "delivered" ? { deliveredAt: new Date().toISOString() } : {}) };
  await db.update(schema.orders).set({ metadata: { ...meta, dfy } }).where(eq(schema.orders.id, id));
  redirect("/admin#dfy");
}

async function markFollowedUp(fd: FormData) {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  await markHandFollowUp(String(fd.get("id")));
  redirect("/admin#follow-ups");
}

async function login(fd: FormData) {
  "use server";
  if (!env.ADMIN_PASSWORD || !signingReady()) redirect("/admin?e=config");
  // Brute-force brake that only counts wrong passwords, so nobody can lock the owner out (see lib/admin-login.ts).
  const ip = clientKey({ headers: await headers() } as unknown as NextRequest);
  const result = await adminLoginAttempt(ip, adminPasswordOk(fd.get("password")));
  if (result !== "ok") redirect(`/admin?e=${result}`);
  await setAdminSession();
  redirect("/admin");
}

const LOGIN_ERRORS: Record<string, string> = {
  wrong: "Wrong password.",
  limit: "Too many attempts. Try again in an hour.",
  config: "Sign-in is switched off: set ADMIN_PASSWORD and SESSION_SECRET (32+ random characters) in the environment, then redeploy.",
};

const usd = (cents: number) => `$${(cents / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

async function AdminInner({ searchParams }: { searchParams: PageProps<"/admin">["searchParams"] }) {
  await io();
  if (!(await isAdmin())) {
    const e = (await searchParams).e;
    const error = typeof e === "string" && Object.hasOwn(LOGIN_ERRORS, e) ? LOGIN_ERRORS[e] : undefined;
    return (
      <form action={login} className="mx-auto mt-24 max-w-sm space-y-3 px-5">
        <h1 className="text-xl font-semibold">Admin</h1>
        <label htmlFor="admin-password" className="field-label">
          Password
        </label>
        <input id="admin-password" className="input" type="password" name="password" autoComplete="current-password" required aria-describedby={error ? "admin-error" : undefined} />
        {error && (
          <p id="admin-error" role="alert" className="field-error">
            {error}
          </p>
        )}
        <button className="btn-primary w-full">Sign in</button>
      </form>
    );
  }
  const db = await getDb();
  const O = schema.orders;
  // One profit formula everywhere (lib/export.ts): counts only statuses where money was really taken, dispute fees,
  // and estimates (flagged) for Stripe fees that couldn't be read yet.
  const moneyRows = await db
    .select({ status: O.status, livemode: O.livemode, amountCents: O.amountCents, refundedCents: O.refundedCents, stripeFeeCents: O.stripeFeeCents, metadata: O.metadata })
    .from(O)
    .where(eq(O.livemode, true));
  const costs = await db
    .select({ category: schema.costLedger.category, provider: schema.costLedger.provider, usd: sql<number>`sum(${schema.costLedger.costUsd})::float` })
    .from(schema.costLedger)
    .groupBy(schema.costLedger.category, schema.costLedger.provider);
  const money = profitSummary(moneyRows, costs.map((c) => ({ category: c.category, costUsd: c.usd })));
  const o = { gross: money.gross, refunds: money.refunds, disputed: money.disputed, fees: money.fees + money.disputeFees, paidCount: money.paidOrders };
  const { direct, marketing, profit } = money;

  const funnel = await db.select({ name: schema.events.name, n: sql<number>`count(*)::int` }).from(schema.events).groupBy(schema.events.name);
  const orders = await db.select().from(O).orderBy(desc(O.createdAt)).limit(50);
  const dfyOrders = await db
    .select()
    .from(O)
    .where(sql`${O.tier} = 'dfy' and ${O.status} in ('paid','dev_unpaid')`)
    .orderBy(desc(O.createdAt))
    .limit(50);
  const R = schema.reports;
  const dfyIds = dfyOrders.map((x) => x.reportId).filter((x): x is string => !!x);
  const dfyTokens = new Map(
    dfyIds.length ? (await db.select({ id: R.id, t: R.accessToken }).from(R).where(inArray(R.id, dfyIds))).map((x) => [x.id, x.t] as const) : [],
  );
  const reports = await db
    .select({ id: R.id, domain: R.domain, kind: R.kind, status: R.status, score: R.score, cost: R.costUsd, demo: R.demo, token: R.accessToken, createdAt: R.createdAt })
    .from(R)
    .orderBy(desc(R.createdAt))
    .limit(50);

  // /sample is the main proof page: it must not show an engine without data.
  const sample = await getSampleView();
  const sampleGaps = sample?.metrics?.engines ? (({ unavailable, noAnswer }) => [...unavailable, ...noAnswer])(engineCoverage(sample.metrics.engines)) : [];

  const E = schema.engineRuns;
  const engineErrors = await db
    .select({ at: E.createdAt, engine: E.engine, via: E.collectedVia, error: E.error, domain: R.domain })
    .from(E)
    .leftJoin(R, eq(R.id, E.reportId))
    .where(eq(E.ok, false))
    .orderBy(desc(E.createdAt))
    .limit(25);
  const emailLog = await db
    .select({ at: schema.events.createdAt, name: schema.events.name, props: schema.events.props })
    .from(schema.events)
    .where(sql`${schema.events.name} in ('email_sent','email_failed','email_skipped')`)
    .orderBy(desc(schema.events.createdAt))
    .limit(15);
  const handLeads = await handFollowUpLeads(nowMs());
  const refTotals = await referralTotals();
  const friendRewards = await allRewards(100).catch(() => []);
  const refAgencies = refTotals.length
    ? await db.select({ id: schema.agencies.id, name: schema.agencies.agencyName, email: schema.agencies.contactEmail }).from(schema.agencies)
    : [];
  const engineHealth = await db
    .select({ engine: E.engine, total: sql<number>`count(*)::int`, failed: sql<number>`(count(*) filter (where not ${E.ok}))::int` })
    .from(E)
    .where(sql`${E.createdAt} > now() - interval '7 days'`)
    .groupBy(E.engine);

  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Admin</h1>
        <div className="flex flex-wrap gap-2">
          <a href="/admin/leaderboards" className="btn-ghost">
            AI leaderboards →
          </a>
          <a href="/admin/prospects" className="btn-ghost">
            Prospects &amp; outreach →
          </a>
          <a href="/admin/broadcast" className="btn-ghost">
            Broadcast →
          </a>
          <a href="/admin/export" className="btn-ghost">
            Export for judges ↓
          </a>
        </div>
      </div>
      {dfyOrders.length > 0 && (
        <div id="dfy" className="mt-4">
          <Table
            title="Done-for-you orders (deliver within 7 days; playbook: marketing/DFY_PLAYBOOK.md)"
            head={["Paid", "Site", "Customer", "Due", "Status", ""]}
            rows={dfyOrders.map((x) => {
              const m = (x.metadata ?? {}) as { email?: string; domain?: string; dfy?: { status?: string; dueAt?: string } };
              const late = m.dfy?.status !== "delivered" && m.dfy?.dueAt && new Date(m.dfy.dueAt).getTime() < nowMs();
              return [
                (x.paidAt ?? x.createdAt).toLocaleDateString(),
                x.reportId && dfyTokens.get(x.reportId) ? <a className="underline" href={`/r/${x.reportId}?t=${dfyTokens.get(x.reportId)}`}>{m.domain}</a> : m.domain,
                m.email ?? "—",
                <span key="d" className={late ? "font-semibold text-red-700" : ""}>{m.dfy?.dueAt ? new Date(m.dfy.dueAt).toLocaleDateString() : "—"}</span>,
                m.dfy?.status ?? "new",
                <form key="f" action={setDfyStatus} className="flex gap-1">
                  <input type="hidden" name="id" value={x.id} />
                  <select name="status" defaultValue={m.dfy?.status ?? "new"} className="rounded border border-line px-1 py-0.5" aria-label="Status">
                    <option value="new">new</option>
                    <option value="in_progress">in progress</option>
                    <option value="delivered">delivered</option>
                  </select>
                  <button className="underline">Save</button>
                </form>,
              ];
            })}
          />
        </div>
      )}
      <form action={makeSample} className="card mt-4 flex flex-wrap items-end gap-3 p-4">
        <label className="text-sm">
          <span className="font-medium">Create the public sample report</span>
          <span className="block text-xs text-muted">Runs a full Pro report (real API costs, budgeted up to $6) and shows it on /sample. Use a well-known company.</span>
          <input name="domain" className="input mt-2 w-64" placeholder="e.g. cal.com" required />
        </label>
        <button className="btn-ghost">Run sample report</button>
      </form>
      {sampleGaps.length > 0 && (
        <p role="alert" className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          The current /sample ({sample?.domain}) has no data for {sampleGaps.join(", ")}. Re-run it once every engine returns answers, and read the new summary before
          launch.
        </p>
      )}
      <p className="mt-3 text-sm">
        <a href="/admin/promos" className="underline">Hidden promo codes</a>: create them in Stripe and see where each one is hidden.
      </p>
      <p className="mt-1 text-sm text-muted">
        Live-mode orders only. Profit = revenue actually charged − refunds − disputes − Stripe fees (incl. dispute fees) − direct product costs − marketing (the contest formula; fixed costs excluded).
      </p>
      {engineHealth.some((h) => h.failed >= 3 && h.failed / h.total >= 0.3) && (
        <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <p className="font-semibold">An AI engine is failing often:</p>
          <ul className="mt-1 list-disc pl-5">
            {engineHealth
              .filter((h) => h.failed >= 3 && h.failed / h.total >= 0.3)
              .map((h) => (
                <li key={h.engine}>
                  {h.engine}: {h.failed} of {h.total} calls failed in the last 7 days
                </li>
              ))}
          </ul>
          <p className="mt-2">See &ldquo;Recent engine errors&rdquo; below for the exact message. Usually a provider balance has run out or a key is wrong.</p>
        </div>
      )}
      <div className="mt-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <Kpi l="Verified profit" v={usd(profit)} strong />
        <Kpi l="Gross revenue" v={usd(o.gross)} />
        <Kpi l="Refunds + disputes" v={usd(o.refunds + o.disputed)} />
        <Kpi l={money.feesEstimated ? `Stripe fees (${money.feesEstimated} estimated)` : "Stripe fees"} v={usd(o.fees)} />
        <Kpi l="Direct + marketing" v={usd(direct + marketing)} />
        <Kpi l="Paid orders" v={String(o.paidCount)} />
      </div>
      <MarginPanel profitCents={profit} />

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <Table title="Costs by provider" head={["Provider", "Category", "USD"]} rows={costs.sort((a, b) => b.usd - a.usd).map((c) => [c.provider, c.category, `$${Number(c.usd).toFixed(2)}`])} />
        <Table title="Funnel events" head={["Event", "Count"]} rows={funnel.sort((a, b) => b.n - a.n).map((f) => [f.name, String(f.n)])} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_2fr]">
        <Table
          title="Engine health (7 days)"
          head={["Engine", "Calls", "Failed"]}
          rows={engineHealth.map((h) => [h.engine, String(h.total), `${h.failed} (${h.total ? Math.round((h.failed / h.total) * 100) : 0}%)`])}
        />
        <Table
          title="Recent engine errors"
          head={["When", "Engine", "Report", "Error"]}
          rows={engineErrors.map((x) => [x.at.toLocaleString(), x.engine, x.domain ?? "—", (x.error ?? "unknown").slice(0, 160)])}
        />
      </div>
      <div id="follow-ups" className="mt-6">
        <Table
          title={`Hand follow-ups (LAUNCH_KIT §7c): free-check users who ticked "send me tips" but never got the automatic ones, now past day 7. Only these people; never email someone who only asked for a copy.${POSTAL_ADDRESS ? "" : " POSTAL_ADDRESS is not set: don't send any until it is (the footer needs it)."}`}
          head={["Checked", "Site", "Email", "Their results", ""]}
          rows={handLeads.map((x) => [
            x.createdAt.toLocaleDateString(),
            x.domain,
            x.email,
            <a key="r" className="underline" href={x.resultsUrl}>
              open
            </a>,
            <form key="f" action={markFollowedUp}>
              <input type="hidden" name="id" value={x.reportId} />
              <button className="underline">Mark sent</button>
            </form>,
          ])}
        />
      </div>
      {refTotals.length > 0 && (
        <div className="mt-6">
          <Table
            title="Referral commissions owed (pay manually via PayPal/Wise after the refund window; already counted as marketing cost)"
            head={["Agency", "Contact", "Sales", "Owed"]}
            rows={refTotals.map((x) => {
              const ag = refAgencies.find((g) => g.id === x.agencyId);
              return [ag?.name ?? x.agencyId, ag?.email ?? "", String(x.sales), `$${x.usd.toFixed(2)}`];
            })}
          />
        </div>
      )}
      {friendRewards.length > 0 && (
        <div className="mt-6" id="friend-rewards">
          <Table
            title="Friend referral rewards (free re-runs, never cash; void on refund or dispute)"
            head={["Code", "Referrer", "Order", "Status", "Unlocks", "Date"]}
            rows={friendRewards.map((w) => [
              w.code ?? "",
              w.referrer ?? "",
              `${w.orderId.slice(0, 8)} · ${w.orderStatus ?? "?"} · $${((w.amountCents ?? 0) / 100).toFixed(2)}`,
              w.status === "redeemed" && w.redeemedReportId ? `redeemed (${w.redeemedReportId.slice(0, 8)})` : w.status,
              w.grantAfter.toISOString().slice(0, 10),
              w.createdAt.toISOString().slice(0, 10),
            ])}
          />
        </div>
      )}
      <div className="mt-6">
        <Table
          title="Recent emails"
          head={["When", "Result", "To (domain)", "Subject", "Error"]}
          rows={emailLog.map((x) => {
            const p = (x.props ?? {}) as { toDomain?: string; subject?: string; error?: string };
            return [x.at.toLocaleString(), x.name.replace("email_", ""), p.toDomain ?? "", p.subject ?? "", p.error ?? ""];
          })}
        />
      </div>
      <div className="mt-6">
        <Table
          title="Orders"
          head={["When", "Tier", "Amount", "Fee", "Status", "Live"]}
          rows={orders.map((x) => [x.createdAt.toLocaleString(), x.tier, usd(x.amountCents), x.stripeFeeCents != null ? usd(x.stripeFeeCents) : "—", x.status, x.livemode ? "yes" : "no"])}
        />
      </div>
      <div className="mt-6">
        <Table
          title="Reports"
          head={["When", "Domain", "Kind", "Status", "Score", "Cost", "Link"]}
          rows={reports.map((r) => [
            r.createdAt.toLocaleString(),
            r.domain + (r.demo ? " (demo)" : ""),
            r.kind,
            r.status,
            r.score != null ? String(r.score) : "—",
            `$${Number(r.cost ?? 0).toFixed(2)}`,
            <a key={r.id} className="underline" href={`/${r.kind === "teaser" ? "t" : "r"}/${r.id}?t=${r.token}`}>
              open
            </a>,
          ])}
        />
      </div>
    </div>
  );
}

/**
 * Margins (lib/margin.ts): the last 30 days of live orders with estimated fees and the AI cost the ledger recorded for
 * each order's reports, orders sold below cost, and whether profit has paid back everything spent on AI so far.
 */
async function MarginPanel({ profitCents }: { profitCents: number }) {
  const db = await getDb();
  const O = schema.orders;
  const L = schema.costLedger;
  const R = schema.reports;
  const since = new Date(nowMs() - 30 * 864e5);
  const rows = await db
    .select({
      id: O.id,
      tier: O.tier,
      status: O.status,
      livemode: O.livemode,
      amountCents: O.amountCents,
      refundedCents: O.refundedCents,
      stripeFeeCents: O.stripeFeeCents,
      at: sql<Date>`coalesce(${O.paidAt}, ${O.createdAt})`,
      domain: sql<string | null>`${O.metadata}->>'domain'`,
      credits: sql<{ credits_snapshot?: unknown; credits_pro?: unknown; credits_teaser?: unknown } | null>`jsonb_build_object('credits_snapshot', ${O.metadata}->'credits_snapshot', 'credits_pro', ${O.metadata}->'credits_pro', 'credits_teaser', ${O.metadata}->'credits_teaser')`,
    })
    .from(O)
    .where(sql`${O.livemode} and ${O.status} in ('paid','partially_refunded','refunded','disputed') and coalesce(${O.paidAt}, ${O.createdAt}) >= ${since}`);
  const ids = rows.map((r) => r.id);
  const ai = ids.length
    ? await db
        .select({ orderId: R.orderId, usd: sql<number>`sum(${L.costUsd})::float` })
        .from(L)
        .innerJoin(R, eq(R.id, L.reportId))
        .where(sql`${L.category} = 'direct_product' and ${inArray(R.orderId, ids)}`)
        .groupBy(R.orderId)
    : [];
  const mkt = ids.length
    ? await db
        .select({ orderId: L.orderId, usd: sql<number>`sum(${L.costUsd})::float` })
        .from(L)
        .where(sql`${L.category} = 'marketing' and ${inArray(L.orderId, ids)}`)
        .groupBy(L.orderId)
    : [];
  const cents = (list: { orderId: string | null; usd: number }[], id: string) => Math.round((list.find((x) => x.orderId === id)?.usd ?? 0) * 100);
  const orders: MarginOrder[] = rows.map((r) => ({ ...r, at: new Date(r.at), recordedCostCents: cents(ai, r.id), marketingCents: cents(mkt, r.id) }));
  const m = marginSummary(orders, since);
  const [spend] = await db
    .select({
      all: sql<number>`coalesce(sum(${L.costUsd}) filter (where ${L.category} = 'direct_product'), 0)::float`,
      checks: sql<number>`coalesce(sum(${L.costUsd}) filter (where ${L.category} = 'direct_product' and ${R.kind} = 'teaser'), 0)::float`,
      fixed: sql<number>`coalesce(sum(${L.costUsd}) filter (where ${L.category} = 'fixed'), 0)::float`,
    })
    .from(L)
    .leftJoin(R, eq(R.id, L.reportId));
  // Real cost per completed run (the ledger's total on each report), against the estimate the price floors rest on.
  const runs = await db
    .select({ kind: R.kind, usd: sql<number>`${R.costUsd}::float` })
    .from(R)
    .where(sql`${R.kind} in ('snapshot','pro') and ${R.status} = 'complete' and not ${R.demo} and ${R.createdAt} >= ${since}`);
  const drift = costDrift(runs.map((r) => ({ kind: r.kind, cents: Math.round(r.usd * 100) })));
  const drifting = drift.filter((d) => d.alarm || d.overPlanning);
  const back = moneyBack({ aiSpentCents: Math.round(spend.all * 100), profitCents, fixedCents: Math.round(spend.fixed * 100) });
  const flagged = [...m.belowCost, ...m.thin, ...m.belowFloor, ...m.unknownCost];
  return (
    <div id="margins" className="mt-6 grid gap-4 lg:grid-cols-[2fr_1fr]">
      {drifting.length > 0 && (
        <div role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-900 lg:col-span-2">
          <p className="font-semibold">Reports cost more than the margin model assumes</p>
          <ul className="mt-1 space-y-0.5 text-xs">
            {drifting.map((d) => (
              <li key={d.kind}>
                {d.kind === "pro" ? "Pro Report" : "Snapshot"}: median {usd(d.medianCents ?? 0)} per run over {d.n} runs (30 days), estimate {usd(d.estimateCents)}
                {d.overPlanning ? `, above the ${usd(d.planningRunCents)} planning cost the license price floors assume` : `, more than ${Math.round(DRIFT_ALARM * 100)}% over`}.
              </li>
            ))}
          </ul>
          <p className="mt-1 text-xs">Update ASSUMED in lib/margin.ts from the cost ledger and re-check the price floors (marketing/MARGINS.md).</p>
        </div>
      )}
      <div className={`card p-4 ${m.belowCost.length ? "border-red-300" : ""}`}>
        <p className="text-sm font-medium">Margins, last 30 days (live orders)</p>
        <div className="mt-2 grid grid-cols-2 gap-2 text-sm sm:grid-cols-5">
          <Mini l="Revenue kept" v={usd(m.revenueCents)} />
          <Mini l={`Fees${m.feesEstimated ? ` (${m.feesEstimated} est.)` : ""}`} v={usd(m.feeCents)} />
          <Mini l="AI cost (ledger + est.)" v={usd(m.costCents)} />
          <Mini l="Commissions" v={usd(m.marketingCents)} />
          <Mini l="Contribution" v={signed(m.profitCents)} />
        </div>
        {m.estimatedCostCents > 0 && (
          <p className="mt-1 text-xs text-muted">
            AI cost includes {usd(m.estimatedCostCents)} estimated for credits sold (agency packs, licenses): their reports run later and aren&apos;t tied to the order, so every
            credit is counted as used. &ldquo;Spent on AI&rdquo; on the right is the ledger only.
          </p>
        )}
        {flagged.length > 0 ? (
          <div role="alert" className="mt-3 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-900">
            <p className="font-semibold">
              {m.belowCost.length} sold below cost, {m.thin.length} under {Math.round(TARGET_MARGIN * 100)}% margin
              {m.belowFloor.length ? `, ${m.belowFloor.length} credit sale${m.belowFloor.length === 1 ? "" : "s"} under the per-report price floor` : ""}
              {m.unknownCost.length ? `, ${m.unknownCost.length} with no cost model (new tier: add it to CREDIT_TIERS in lib/margin.ts)` : ""}
            </p>
            <ul className="mt-1 space-y-0.5">
              {flagged.slice(0, 12).map((r) => (
                <li key={r.id}>
                  {r.at.toISOString().slice(0, 10)} · {r.tier} · {r.domain ?? "—"} · kept {usd(r.revenueCents)} − fee {usd(r.feeCents)} − AI {usd(r.costCents)}
                  {r.costEstimated ? " (est.)" : ""}
                  {r.flag === "unknown_cost" ? " (no cost model)" : r.flag === "below_floor" ? " (under the price floor)" : ""}
                  {r.marketingCents ? ` − commission ${usd(r.marketingCents)}` : ""} = <strong>{signed(r.profitCents)}</strong>
                  {r.status !== "paid" ? ` (${r.status})` : ""}
                </li>
              ))}
            </ul>
            <p className="mt-1">Why each path can lose money, and what to change: marketing/MARGINS.md.</p>
          </div>
        ) : (
          <p className="mt-3 text-xs text-muted">
            No order in the last 30 days was sold below cost or under {Math.round(TARGET_MARGIN * 100)}% margin. Fees are estimated (card + Managed Payments) where Stripe&apos;s
            real fee wasn&apos;t recorded.
          </p>
        )}
      </div>
      <div className={`card p-4 ${back.recouped ? "" : "border-amber-300"}`}>
        <p className="text-sm font-medium">Money back</p>
        <p className="mt-2 text-xs text-muted">All time, ledger only (no estimates). AI spend includes free checks ({usd(Math.round(spend.checks * 100))}).</p>
        <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
          <Mini l="Spent on AI" v={usd(back.aiSpentCents)} />
          <Mini l="Kept from sales" v={usd(back.keptCents)} />
        </div>
        <div className="mt-3 h-2 overflow-hidden rounded bg-line" aria-hidden>
          <div className={`h-full ${back.recouped ? "bg-green-600" : "bg-amber-500"}`} style={{ width: `${Math.round(back.share * 100)}%` }} />
        </div>
        <p className="mt-2 text-sm">
          {back.recouped ? (
            <>
              <strong>Recouped.</strong> Sales have paid back every AI dollar, plus {usd(back.profitCents)} profit.
            </>
          ) : (
            <>
              <strong>{usd(back.toGoCents)} to go</strong> until sales pay back the AI spend ({Math.round(back.share * 100)}% so far).
            </>
          )}
        </p>
        {spend.fixed > 0 && <p className="mt-1 text-xs text-muted">After fixed costs recorded in the ledger: {usd(back.afterFixedCents)}.</p>}
      </div>
    </div>
  );
}

/** "-$1.70" rather than "$-1.70". */
const signed = (cents: number) => (cents < 0 ? `-${usd(-cents)}` : usd(cents));

function Mini({ l, v }: { l: string; v: string }) {
  return (
    <div>
      <p className="text-xs text-muted">{l}</p>
      <p className="font-semibold">{v}</p>
    </div>
  );
}

function Kpi({ l, v, strong }: { l: string; v: string; strong?: boolean }) {
  return (
    <div className={`card p-4 ${strong ? "ring-2 ring-accent" : ""}`}>
      <p className="text-xs text-muted">{l}</p>
      <p className="mt-1 text-xl font-semibold">{v}</p>
    </div>
  );
}

function Table({ title, head, rows }: { title: string; head: string[]; rows: React.ReactNode[][] }) {
  return (
    <div className="card overflow-x-auto">
      <p className="border-b border-line p-3 text-sm font-medium">{title}</p>
      <table className="w-full text-left text-xs">
        <thead className="text-muted">
          <tr>
            {head.map((h, i) => (
              <th key={i} className="p-2">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i} className="border-t border-line/60">
              {r.map((c, j) => (
                <td key={j} className="p-2">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Admin(props: PageProps<"/admin">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <AdminInner searchParams={props.searchParams} />
    </Suspense>
  );
}
