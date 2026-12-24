import { io } from "next/cache";
import { Suspense } from "react";
import { PageLoading } from "@/components/PageLoading";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, desc, eq, gt, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { getAgencySession } from "@/lib/session";
import { createReport, kickoff, track } from "@/lib/reports";
import { normalizeDomain } from "@/lib/domains";
import { appUrl } from "@/lib/env";
import { REFERRAL_RATE, ensureRefCode, referralTotals } from "@/lib/referrals";
import { CopyButton } from "@/components/report/CopyButton";
import { TIERS } from "@/lib/pipeline/presets";
import { AGENCY_TIERS, packCredits, type AgencyTier } from "@/lib/money";
import { startAgencyCheckout } from "@/lib/agency-checkout";
import { dollars } from "@/lib/ladder";

export const metadata: Metadata = { title: "Agency dashboard", robots: { index: false } };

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

async function saveSettings(fd: FormData) {
  "use server";
  const a = await requireAgency();
  const db = await getDb();
  const str = (k: string, max = 200) => String(fd.get(k) ?? "").trim().slice(0, max) || null;
  const color = str("primaryColor", 7);
  await db
    .update(schema.agencies)
    .set({
      agencyName: str("agencyName", 80) ?? a.agencyName,
      logoUrl: str("logoUrl", 500),
      primaryColor: color && /^#[0-9a-f]{6}$/i.test(color) ? color : a.primaryColor,
      bookingUrl: str("bookingUrl", 500),
      contactEmail: str("contactEmail"),
      showPoweredBy: fd.get("showPoweredBy") === "on",
    })
    .where(eq(schema.agencies.id, a.id));
  revalidatePath("/agency");
}

async function runReport(fd: FormData) {
  "use server";
  const a = await requireAgency();
  const kind = (["snapshot", "pro", "teaser"].includes(String(fd.get("kind"))) ? fd.get("kind") : "snapshot") as Kind;
  const domain = normalizeDomain(String(fd.get("domain") ?? ""));
  if (!domain) redirect("/agency?err=domain");
  const db = await getDb();
  const col = schema.agencies[CREDIT_COL[kind]];
  const spent = await db
    .update(schema.agencies)
    .set({ [CREDIT_COL[kind]]: sql`${col} - 1` })
    .where(and(eq(schema.agencies.id, a.id), gt(col, 0)))
    .returning({ id: schema.agencies.id });
  if (!spent.length) redirect("/agency?err=credits");
  const r = await createReport({
    kind,
    domain,
    source: "agency",
    agencyId: a.id,
    email: String(fd.get("notify") ?? "").trim() || a.contactEmail,
    whiteLabel: {
      agencyName: a.agencyName ?? undefined,
      logoUrl: a.logoUrl ?? undefined,
      primaryColor: a.primaryColor ?? undefined,
      bookingUrl: a.bookingUrl ?? undefined,
      contactEmail: a.contactEmail ?? undefined,
      showPoweredBy: a.showPoweredBy,
    },
  });
  await track("agency_report", { kind, domain }, r.id);
  await kickoff(r.id);
  revalidatePath("/agency");
  redirect("/agency?started=1");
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

async function AgencyDashboardInner(props: PageProps<"/agency">) {
  const a = await requireAgency();
  const sp = await props.searchParams;
  const db = await getDb();
  const refCode = await ensureRefCode(a.id);
  const [ref] = await referralTotals(a.id);
  const refLink = `${appUrl}/?ref=${refCode}`;
  const reports = await db
    .select({ id: schema.reports.id, domain: schema.reports.domain, kind: schema.reports.kind, status: schema.reports.status, score: schema.reports.score, token: schema.reports.accessToken, createdAt: schema.reports.createdAt })
    .from(schema.reports)
    .where(eq(schema.reports.agencyId, a.id))
    .orderBy(desc(schema.reports.createdAt))
    .limit(100);

  return (
    <div className="mx-auto max-w-5xl px-5 py-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow">Agency dashboard</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight">{a.agencyName}</h1>
        </div>
        <div className="flex gap-3 text-sm">
          <Credit label="Snapshot" n={a.creditsSnapshot} />
          <Credit label="Pro" n={a.creditsPro} />
          <Credit label="Quick checks" n={a.creditsTeaser} />
        </div>
      </div>

      {sp.err === "credits" && (
        <p className="mt-6 rounded-lg bg-red-50 p-3 text-sm text-red-800">
          No credits left for that report type.{" "}
          <a className="underline" href="#buy">
            Buy more reports
          </a>
          .
        </p>
      )}
      {sp.err === "checkout" && <p className="mt-6 rounded-lg bg-red-50 p-3 text-sm text-red-800">Couldn&apos;t open the payment page. Please try again in a moment.</p>}
      {sp.err === "email" && <p className="mt-6 rounded-lg bg-red-50 p-3 text-sm text-red-800">Add a contact email in the white-label settings below first, so we can send your receipt.</p>}
      {sp.topup && (
        <p role="status" className="mt-6 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">
          Thanks! Your new credits are added to {a.agencyName ?? "your account"} as soon as Stripe confirms the payment (usually a few seconds). Refresh to see them.
        </p>
      )}
      {sp.err === "domain" && <p className="mt-6 rounded-lg bg-red-50 p-3 text-sm text-red-800">That doesn&apos;t look like a valid website.</p>}
      {sp.started && <p className="mt-6 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Report started. It&apos;ll be ready in about 10 minutes and appears below.</p>}

      <form action={runReport} className="card mt-8 grid gap-3 p-6 md:grid-cols-[1fr_160px_1fr_auto] md:items-end">
        <label className="text-sm">
          <span className="font-medium">Client website</span>
          <input name="domain" className="input mt-1" placeholder="client.com" required />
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
      </form>

      <div className="card mt-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line text-xs text-muted">
            <tr>
              <th className="p-3">Client</th>
              <th className="p-3">Type</th>
              <th className="p-3">Status</th>
              <th className="p-3">Score</th>
              <th className="p-3">Created</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody>
            {reports.map((r) => (
              <tr key={r.id} className="border-b border-line/60 last:border-0">
                <td className="p-3 font-medium">{r.domain}</td>
                <td className="p-3">{r.kind}</td>
                <td className="p-3">{r.status}</td>
                <td className="p-3">{r.status === "complete" ? r.score : "—"}</td>
                <td className="p-3 text-muted">{r.createdAt.toLocaleDateString()}</td>
                <td className="p-3 text-right">
                  <a className="underline" href={`/${r.kind === "teaser" ? "t" : "r"}/${r.id}?t=${r.token}`}>
                    Open
                  </a>
                </td>
              </tr>
            ))}
            {!reports.length && (
              <tr>
                <td className="p-4 text-muted" colSpan={6}>
                  No reports yet. Run your first one above.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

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
          <code className="rounded-lg border border-line bg-stone-50 px-3 py-2 text-sm">{refLink}</code>
          <CopyButton text={refLink} label="Copy link" />
        </div>
      </div>

      <details className="card mt-6 p-6">
        <summary className="cursor-pointer font-medium">White-label settings</summary>
        <form action={saveSettings} className="mt-4 grid gap-3 sm:grid-cols-2">
          <Field name="agencyName" label="Agency name" value={a.agencyName} />
          <Field name="logoUrl" label="Logo URL" value={a.logoUrl} />
          <Field name="primaryColor" label="Brand colour (#hex)" value={a.primaryColor} />
          <Field name="bookingUrl" label="Booking link (shown on reports)" value={a.bookingUrl} />
          <Field name="contactEmail" label="Contact email (shown on reports)" value={a.contactEmail} />
          <label className="flex items-center gap-2 self-end text-sm">
            <input type="checkbox" name="showPoweredBy" defaultChecked={a.showPoweredBy} /> Show &ldquo;Powered by WhyThem&rdquo;
          </label>
          <button className="btn-primary sm:col-span-2 sm:w-fit">Save</button>
        </form>
        <p className="mt-3 text-xs text-muted">Changes apply to new reports.</p>
      </details>
    </div>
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

function Field({ name, label, value }: { name: string; label: string; value: string | null }) {
  return (
    <label className="text-sm">
      <span className="font-medium">{label}</span>
      <input name={name} className="input mt-1" defaultValue={value ?? ""} />
    </label>
  );
}

export default function AgencyDashboard(props: PageProps<"/agency">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <AgencyDashboardInner {...props} />
    </Suspense>
  );
}
