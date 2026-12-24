import { Suspense } from "react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { revalidatePath, io, updateTag } from "next/cache";
import { eq, inArray } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { isAdmin } from "@/lib/session";
import { createReport, kickoff } from "@/lib/reports";
import { normalizeDomain } from "@/lib/domains";
import { listLeaderboards, rankRows, slugify } from "@/lib/leaderboards";
import { PageLoading } from "@/components/PageLoading";

export const metadata: Metadata = { title: "Leaderboards (admin)", robots: { index: false } };

async function guard() {
  if (!(await isAdmin())) redirect("/admin");
}

/** New category: a leaderboard-kind report seeded from a well-known site in the category (questions stay neutral). */
async function createLeaderboard(fd: FormData) {
  "use server";
  await guard();
  const category = String(fd.get("category") ?? "").trim().slice(0, 80);
  const seed = normalizeDomain(String(fd.get("seed") ?? ""));
  if (!category || !seed) redirect("/admin/leaderboards?err=input");
  const slug = slugify(String(fd.get("slug") ?? "") || category);
  const db = await getDb();
  const [exists] = await db.select({ id: schema.leaderboards.id }).from(schema.leaderboards).where(eq(schema.leaderboards.slug, slug));
  if (exists) redirect("/admin/leaderboards?err=slug");
  const r = await createReport({ kind: "leaderboard", domain: seed, source: "leaderboard", status: "queued" });
  await db.insert(schema.leaderboards).values({ slug, category, seedDomain: seed, reportId: r.id });
  await kickoff(r.id);
  redirect("/admin/leaderboards?started=" + slug);
}

/** Monthly refresh: same category and seed; the current snapshot becomes the comparison. */
async function refreshLeaderboard(fd: FormData) {
  "use server";
  await guard();
  const db = await getDb();
  const [lb] = await db.select().from(schema.leaderboards).where(eq(schema.leaderboards.id, String(fd.get("id"))));
  if (!lb) return;
  const r = await createReport({ kind: "leaderboard", domain: lb.seedDomain, source: "leaderboard", status: "queued" });
  await db.update(schema.leaderboards).set({ prevReportId: lb.reportId, reportId: r.id, updatedAt: new Date() }).where(eq(schema.leaderboards.id, lb.id));
  await kickoff(r.id);
  revalidatePath("/admin/leaderboards");
}

async function saveLeaderboard(fd: FormData) {
  "use server";
  await guard();
  const db = await getDb();
  await db
    .update(schema.leaderboards)
    .set({
      category: String(fd.get("category") ?? "").trim().slice(0, 80) || undefined,
      notes: String(fd.get("notes") ?? "").trim().slice(0, 4000) || null,
      published: fd.get("published") === "on",
      updatedAt: new Date(),
    })
    .where(eq(schema.leaderboards.id, String(fd.get("id"))));
  updateTag("leaderboards");
  revalidatePath("/admin/leaderboards");
}

/** Every ranked vendor below #1 with a real domain becomes a prospect with a leaderboard-based draft. */
async function toProspects(fd: FormData) {
  "use server";
  await guard();
  const db = await getDb();
  const [lb] = await db.select().from(schema.leaderboards).where(eq(schema.leaderboards.id, String(fd.get("id"))));
  if (!lb?.reportId) return;
  const [r] = await db.select().from(schema.reports).where(eq(schema.reports.id, lb.reportId));
  if (!r || r.status !== "complete") return;
  const rows = rankRows(r);
  const leader = rows[0];
  const targets = rows.slice(1).filter((x) => x.domain);
  const existing = new Set(
    (await db.select({ d: schema.prospects.domain }).from(schema.prospects).where(inArray(schema.prospects.domain, targets.map((x) => x.domain!).concat("-")))).map((x) => x.d),
  );
  let n = 0;
  for (const x of targets) {
    if (existing.has(x.domain!)) continue;
    await db.insert(schema.prospects).values({
      domain: x.domain!,
      companyName: x.name,
      segment: lb.category,
      source: "leaderboard",
      status: "ready",
      personalization: { leaderboard: lb.slug, category: lb.category, rank: x.rank, of: rows.length, share: x.share, leader: leader.name, leaderShare: leader.share },
    });
    n++;
  }
  redirect(`/admin/prospects?added=${n}`);
}

async function Inner(props: PageProps<"/admin/leaderboards">) {
  await io();
  await guard();
  const sp = await props.searchParams;
  const rows = await listLeaderboards(false);
  const db = await getDb();
  const ids = rows.map((r) => r.reportId).filter((x): x is string => !!x);
  const reports = ids.length ? await db.select({ id: schema.reports.id, status: schema.reports.status, cost: schema.reports.costUsd, demo: schema.reports.demo }).from(schema.reports).where(inArray(schema.reports.id, ids)) : [];
  const st = new Map(reports.map((r) => [r.id, r]));

  return (
    <div className="mx-auto max-w-5xl px-5 py-12">
      <a href="/admin" className="text-sm text-muted underline">
        ← Admin
      </a>
      <h1 className="mt-2 text-2xl font-semibold">AI leaderboards</h1>
      <p className="mt-1 max-w-3xl text-sm text-muted">
        Public &ldquo;Who AI recommends for [category]&rdquo; pages. Each run asks 20 neutral buyer questions (no brand names) on 5 engines, budgeted up to $5. Review a page before
        publishing: check that brand names are merged correctly. Use them for outreach and posts; they won&apos;t bring much search traffic quickly.
      </p>
      {sp.err && <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{sp.err === "slug" ? "That URL is taken." : "Enter a category and a valid seed website."}</p>}
      {sp.started && <p className="mt-3 rounded-lg bg-emerald-50 p-3 text-sm text-emerald-900">Started. It takes about 10 minutes; refresh this page.</p>}

      <form action={createLeaderboard} className="card mt-6 grid gap-3 p-5 sm:grid-cols-[1fr_220px_180px_auto] sm:items-end">
        <label className="text-sm">
          <span className="font-medium">Category (as buyers say it)</span>
          <input name="category" className="input mt-1" placeholder="CRM software for small businesses" required />
        </label>
        <label className="text-sm">
          <span className="font-medium">Seed website in the category</span>
          <input name="seed" className="input mt-1" placeholder="pipedrive.com" required />
        </label>
        <label className="text-sm">
          <span className="font-medium">URL (optional)</span>
          <input name="slug" className="input mt-1" placeholder="crm-small-business" />
        </label>
        <button className="btn-primary">Build</button>
      </form>

      <div className="mt-8 space-y-4">
        {rows.map((lb) => {
          const rep = lb.reportId ? st.get(lb.reportId) : undefined;
          const done = rep?.status === "complete";
          return (
            <div key={lb.id} className="card p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">
                    {lb.category} {lb.published ? <span className="ml-2 rounded bg-emerald-100 px-2 py-0.5 text-xs text-emerald-800">published</span> : <span className="ml-2 rounded bg-stone-100 px-2 py-0.5 text-xs text-muted">draft</span>}
                  </p>
                  <p className="text-xs text-muted">
                    /ai-leaderboard/{lb.slug} · seed {lb.seedDomain} · {rep ? `${rep.status}${rep.demo ? " · DEMO DATA" : ""} · $${Number(rep.cost ?? 0).toFixed(2)}` : "no run"}
                    {lb.prevReportId ? " · has previous snapshot" : ""}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2 text-sm">
                  <a className="btn-ghost !px-3 !py-1.5" href={`/ai-leaderboard/${lb.slug}`} target="_blank">
                    {done ? "Preview" : "Progress"}
                  </a>
                  <form action={refreshLeaderboard}>
                    <input type="hidden" name="id" value={lb.id} />
                    <button className="btn-ghost !px-3 !py-1.5">New monthly snapshot</button>
                  </form>
                  {done && (
                    <form action={toProspects}>
                      <input type="hidden" name="id" value={lb.id} />
                      <button className="btn-primary !px-3 !py-1.5">Create outreach drafts</button>
                    </form>
                  )}
                </div>
              </div>
              <form action={saveLeaderboard} className="mt-4 grid gap-3">
                <input type="hidden" name="id" value={lb.id} />
                <input name="category" className="input" defaultValue={lb.category} aria-label="Category" />
                <textarea name="notes" className="input" rows={3} defaultValue={lb.notes ?? ""} placeholder="Your analysis: what stands out, surprises, what it means for buyers (shown on the page)." aria-label="Notes" />
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-2 text-sm">
                    <input type="checkbox" name="published" defaultChecked={lb.published} disabled={!done || rep?.demo} /> Published
                  </label>
                  <button className="btn-ghost !px-3 !py-1.5 text-sm">Save</button>
                </div>
              </form>
            </div>
          );
        })}
        {!rows.length && <p className="text-sm text-muted">No leaderboards yet.</p>}
      </div>
    </div>
  );
}

export default function AdminLeaderboards(props: PageProps<"/admin/leaderboards">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <Inner {...props} />
    </Suspense>
  );
}
