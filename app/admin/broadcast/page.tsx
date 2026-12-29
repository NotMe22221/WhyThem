import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { isAdmin } from "@/lib/session";
import { env } from "@/lib/env";
import { POSTAL_ADDRESS } from "@/lib/site";
import { PageLoading } from "@/components/PageLoading";
import {
  BROADCAST,
  CAMPAIGN_RE,
  DEFAULT_CAMPAIGN,
  campaignProgress,
  getAudience,
  liveVars,
  loadDraft,
  notReady,
  renderBroadcast,
  saveDraft,
  sendBroadcastBatch,
  sendBroadcastTest,
  type Draft,
} from "@/lib/broadcast";

export const metadata: Metadata = { title: "Broadcast", robots: { index: false } };
// A batch sends for up to ~4 minutes (lib/broadcast BROADCAST.TIME_BUDGET_MS); Vercel's limit for the action is this.
export const maxDuration = 300;

const campaignOf = (v: unknown) => {
  const c = String(v ?? "").trim().toLowerCase();
  return CAMPAIGN_RE.test(c) ? c : DEFAULT_CAMPAIGN;
};
const draftOf = (fd: FormData): Draft => ({ subject: String(fd.get("subject") ?? ""), body: String(fd.get("body") ?? "") });
const back = (c: string, msg: string): never => redirect(`/admin/broadcast?c=${encodeURIComponent(c)}&r=${encodeURIComponent(msg)}`);

async function saveAction(fd: FormData) {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  const c = campaignOf(fd.get("campaign"));
  await saveDraft(c, draftOf(fd));
  back(c, "Draft saved.");
}

async function testAction(fd: FormData) {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  const c = campaignOf(fd.get("campaign"));
  const d = draftOf(fd);
  await saveDraft(c, d);
  const r = await sendBroadcastTest({ campaignId: c, draft: d });
  back(c, r.message);
}

async function sendAction(fd: FormData) {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  const c = campaignOf(fd.get("campaign"));
  const d = draftOf(fd);
  const r = await sendBroadcastBatch({ campaignId: c, confirm: String(fd.get("confirm") ?? ""), draft: d });
  if (!r.ok) back(c, r.message);
  else
    back(
      c,
      `Sent ${r.sent}${r.failed ? `, ${r.failed} refused by the email provider (will be retried on the next click)` : ""}${r.unsure ? `, ${r.unsure} unsure (the provider's answer was lost; they may have it, so they won't be emailed again: check Resend's log)` : ""}${r.unsubscribed ? `, ${r.unsubscribed} had unsubscribed` : ""}. ` +
        (r.remaining
          ? `${r.remaining} of ${r.total} still to go${r.waiting ? ` (${r.waiting} got another email from us in the last 24 hours and are waiting for the one-a-day gap)` : ""}${r.stoppedBy === "batch" ? ` (batches are ${BROADCAST.BATCH_MAX} emails)` : r.stoppedBy === "time" ? " (stopped before the time limit)" : ""}: type SEND and click again.`
          : `Done: all ${r.total} people have it.`),
    );
}

async function BroadcastInner(props: PageProps<"/admin/broadcast">) {
  await io();
  if (!(await isAdmin())) redirect("/admin");
  const sp = await props.searchParams;
  const campaign = campaignOf(sp.c);
  const result = typeof sp.r === "string" ? sp.r : null;
  const [aud, { draft, locked }] = await Promise.all([getAudience(), loadDraft(campaign)]);
  const progress = await campaignProgress(campaign, aud.covered);
  const preview = renderBroadcast(draft, await liveVars(campaign));
  const problems = notReady();
  const n = progress.remaining;
  const scoped = !!aud.since && aud.forms.length > 0;
  const canSend = scoped && n > 0 && problems.length === 0;
  const since = aud.since?.toISOString().replace("T", " ").slice(0, 16);

  return (
    <div className="mx-auto max-w-4xl px-5 py-12">
      <p className="text-sm">
        <Link href="/admin" className="underline">
          Admin
        </Link>{" "}
        / Broadcast
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Launch email</h1>
      <p className="mt-2 text-muted">
        One email to people who opted in to follow-ups, sent only when you press the button. Each person gets it once per campaign key, however often you click; the unsubscribe
        link and postal address are added automatically. Send yourself a test first.
      </p>

      {problems.length > 0 && (
        <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          {problems.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
      )}
      {!scoped && (
        <div role="alert" className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950">
          <p className="font-semibold">Sending is off until the opt-in wording covers product news.</p>
          <p className="mt-1">
            People ticked a box promising only follow-ups about their own check (&ldquo;two short follow-up emails with tips on my results and the current price&rdquo;) or their
            unfinished checkout, and the privacy page says the same. A launch announcement isn&apos;t covered, so emailing those {aud.people.length} people would break that promise.
          </p>
          <p className="mt-1">
            To use this: change the checkbox wording on every opt-in form and the privacy page to include occasional product news, in one deploy. Then set{" "}
            <code>BROADCAST_CONSENT_FORMS</code> to the forms you changed (<code>free_check,checkout</code>) and <code>BROADCAST_CONSENT_SINCE</code> to the moment the deploy went
            live (UTC, e.g. 2026-12-29T20:00:00Z) in Vercel, and redeploy. Only opt-ins on those forms from then on count. See marketing/SEND_KIT.md §b.
          </p>
        </div>
      )}

      <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat l="Opted in (deduped)" v={aud.people.length} />
        <Stat l={scoped ? `Covered (opted in on ${aud.forms.join(" / ")} since ${since} UTC)` : "Covered by the wording"} v={aud.covered.length} strong />
        <Stat l={`Sent (campaign ${campaign})`} v={progress.sent} />
        <Stat l={progress.waiting ? `Still to send (${progress.waiting} waiting for the 1-a-day gap)` : "Still to send"} v={n} />
      </div>
      <p className="mt-2 text-xs text-muted">
        Not counted: {aud.excluded.unsubscribed} unsubscribed, {aud.excluded.internal} whythem.dev / test / diagnostic addresses, {aud.excluded.invalid} invalid. Free checks
        and buyers are merged by mailbox (ann+x@gmail.com and a.nn@gmail.com are one person); agency and white-label client reports are never included.
      </p>

      {result && (
        <p role="status" className="card mt-6 whitespace-pre-wrap p-4 text-sm">
          {result}
        </p>
      )}

      <form className="mt-6 space-y-4">
        <label className="block text-sm">
          <span className="font-medium">Campaign key</span>
          <span className="block text-xs text-muted">Each key is one email: a person never gets the same key twice. Use a new key only for a different email.</span>
          <input name="campaign" defaultValue={campaign} className="input mt-1 w-full max-w-xs font-mono" pattern="[a-z0-9][a-z0-9-]{2,39}" required />
        </label>
        {locked && <p className="text-sm text-amber-900">Sending has started for this campaign, so its text is locked: every batch sends the same email.</p>}
        <label className="block text-sm">
          <span className="font-medium">Subject</span>
          <input name="subject" defaultValue={draft.subject} readOnly={locked} className="input mt-1 w-full" maxLength={200} required />
        </label>
        <label className="block text-sm">
          <span className="font-medium">Body (plain text)</span>
          <span className="block text-xs text-muted">
            Filled in when each batch is sent, so they&apos;re never out of date: <code>{"{{ph}}"}</code> Product Hunt line (only when PRODUCT_HUNT_URL is set),{" "}
            <code>{"{{deal}}"}</code> HUNTED line (only while the code works), <code>{"{{prices}}"}</code> live early-buyer prices, <code>{"{{licenses}}"}</code>,{" "}
            <code>{"{{check}}"}</code> free check link, <code>{"{{sign}}"}</code> your name.
          </span>
          <textarea name="body" defaultValue={draft.body} readOnly={locked} rows={18} className="input mt-1 w-full font-mono text-xs" required />
        </label>
        <div className="flex flex-wrap gap-2">
          {!locked && (
            <button formAction={saveAction} className="btn-ghost">
              Save draft
            </button>
          )}
          <button formAction={testAction} className="btn-ghost" disabled={!env.ADMIN_EMAIL}>
            {env.ADMIN_EMAIL ? `Send test to ${env.ADMIN_EMAIL}` : "Send test (set ADMIN_EMAIL first)"}
          </button>
        </div>
        <div className="card space-y-2 p-4">
          <label className="block text-sm">
            <span className="font-medium">Type SEND to confirm</span>
            <input name="confirm" className="input mt-1 w-40 font-mono" autoComplete="off" spellCheck={false} />
          </label>
          <button formAction={sendAction} className="btn-primary" disabled={!canSend}>
            {n > 0 ? `Send to ${n} ${n === 1 ? "person" : "people"}` : "Nobody left to send to"}
          </button>
          <p className="text-xs text-muted">
            Sends up to {BROADCAST.BATCH_MAX} per click (about one every {BROADCAST.GAP_MS / 1000}s, inside the email provider&apos;s rate limit and the 5-minute server limit).
            If people remain, type SEND and click again. A double click or a retry never emails anyone twice.
          </p>
        </div>
      </form>

      <h2 className="mt-10 text-lg font-semibold">Preview with today&apos;s values</h2>
      <div className="card mt-3 overflow-hidden">
        <p className="border-b border-line p-3 text-sm">
          <span className="text-muted">Subject:</span> {preview.subject}
        </p>
        <pre className="whitespace-pre-wrap break-words p-4 font-sans text-sm leading-relaxed">
          {preview.body}
          {"\n\n--\nYou're getting this because you asked for follow-ups or bought a report on whythem.dev.\nUnsubscribe in one click: (personal link)\n"}
          {POSTAL_ADDRESS ?? "(POSTAL_ADDRESS not set)"}
        </pre>
      </div>
    </div>
  );
}

function Stat({ l, v, strong }: { l: string; v: number; strong?: boolean }) {
  return (
    <div className={`card p-4 ${strong ? "ring-2 ring-accent" : ""}`}>
      <p className="text-xs text-muted">{l}</p>
      <p className="mt-1 text-2xl font-semibold">{v}</p>
    </div>
  );
}

export default function BroadcastPage(props: PageProps<"/admin/broadcast">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <BroadcastInner {...props} />
    </Suspense>
  );
}
