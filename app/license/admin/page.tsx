import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { isAdmin } from "@/lib/session";
import { PageLoading } from "@/components/PageLoading";
import { licenseAdminRows, maskedKey, reissueLicenseKey, releaseStuckRedemptions, resendLicenseKey, type LicenseAdminRow } from "@/lib/licenses";
import { LICENSES, isLicenseId } from "@/lib/pipeline/presets";

export const metadata: Metadata = { title: "Licenses", robots: { index: false, follow: false } };

const back = (msg: string) => redirect("/license/admin?r=" + encodeURIComponent(msg));
const field = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v.trim() : "";
};
const okEmail = (e: string) => !e || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);

/** Email the same key again (only while its sealed copy is kept: not yet both shown and emailed). */
async function resendKey(form: FormData) {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  const to = field(form, "to");
  if (!okEmail(to)) back("That email address doesn't look right.");
  const r = await resendLicenseKey(field(form, "orderId"), to || undefined);
  back(r.ok ? `Key ending ${r.last4}: ${r.emailed ? `emailed to ${r.to}` : `email FAILED to ${r.to || "(no address)"}`}.` : r.error);
}

/** Replace the key: the old one stops working, the new one is emailed. */
async function reissueKey(form: FormData) {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  const to = field(form, "to");
  if (!okEmail(to)) back("That email address doesn't look right.");
  if (field(form, "confirm") !== "yes") back("Tick the box to confirm: the old key stops working at once.");
  const r = await reissueLicenseKey(field(form, "orderId"), to || undefined);
  back(r.ok ? `New key ending ${r.last4} issued (the old key no longer works): ${r.emailed ? `emailed to ${r.to}` : `email FAILED to ${r.to || "(no address)"}; use Resend once fixed`}.` : r.error);
}

async function releaseStuck(form: FormData) {
  "use server";
  if (!(await isAdmin())) redirect("/admin");
  const n = await releaseStuckRedemptions(field(form, "licenseId"));
  back(`${n} stuck redemption${n === 1 ? "" : "s"} released; credit${n === 1 ? "" : "s"} given back.`);
}

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const day = (iso: string | null) => (iso ? iso.slice(0, 10) : "");

function Row({ x }: { x: LicenseAdminRow }) {
  const l = x.license;
  const label = isLicenseId(x.tier) ? LICENSES[x.tier].label : x.tier;
  const unused = l ? (l.status === "active" ? l.remaining : 0) : null;
  return (
    <tr className="border-b border-line/70 align-top">
      <td className="py-2 pr-3">
        <span className="font-medium">{label}</span>
        <br />
        <span className="text-xs text-muted">{[day(x.paidAt), x.orderStatus, x.livemode ? "" : "test"].filter(Boolean).join(" · ")}</span>
        <br />
        <span className="font-mono text-[11px] text-muted">{x.orderId}</span>
      </td>
      <td className="py-2 pr-3">
        {money(x.amountCents)}
        {x.refundedCents ? <span className="block text-xs text-muted">refunded {money(x.refundedCents)}</span> : null}
      </td>
      <td className="py-2 pr-3 break-all">{x.email ?? "?"}</td>
      <td className="py-2 pr-3">
        {l ? (
          <>
            <span className="font-mono text-xs whitespace-nowrap">{maskedKey(l.last4)}</span>
            <br />
            <span className={l.status === "active" ? "" : "text-red-700"}>{l.status}</span>
            {l.note ? <span className="block text-xs text-muted">{l.note}</span> : null}
          </>
        ) : (
          <span className="text-red-700">not issued</span>
        )}
      </td>
      <td className="py-2 pr-3 whitespace-nowrap">
        {l ? (
          <>
            <span className="font-medium">{unused}</span> unused of {l.total}
            <span className="block text-xs text-muted">
              {x.used} run{l.removed ? ` · ${l.removed} refunded` : ""}
            </span>
            {x.drift ? <span className="block text-xs font-medium text-red-700">credits off by {x.drift > 0 ? `+${x.drift}` : x.drift}</span> : null}
            {x.stuck ? (
              <form action={releaseStuck} className="mt-1">
                <input type="hidden" name="licenseId" value={l.id} />
                <button className="btn-link text-xs">{x.stuck} stuck: give back</button>
              </form>
            ) : null}
          </>
        ) : null}
      </td>
      <td className="py-2 pr-3 text-xs">
        {x.emailed ? "emailed" : <span className="font-medium text-red-700">not emailed</span>}
        <br />
        {x.revealed ? "shown" : "not shown yet"}
      </td>
      <td className="py-2">
        {l && l.status === "active" ? (
          <div className="flex min-w-[220px] flex-col gap-2">
            {x.resendable ? (
              <form action={resendKey} className="flex gap-1.5">
                <input type="hidden" name="orderId" value={x.orderId} />
                <input name="to" type="email" placeholder="same address" aria-label="Resend to (optional)" className="input h-8 min-w-0 flex-1 text-xs" />
                <button className="btn-ghost h-8 px-2 text-xs">Resend key</button>
              </form>
            ) : null}
            <form action={reissueKey} className="flex flex-wrap items-center gap-1.5">
              <input type="hidden" name="orderId" value={x.orderId} />
              <input name="to" type="email" placeholder="same address" aria-label="Send new key to (optional)" className="input h-8 min-w-0 flex-1 text-xs" />
              <label className="flex items-center gap-1 text-xs">
                <input type="checkbox" name="confirm" value="yes" /> old key stops
              </label>
              <button className="btn-ghost h-8 px-2 text-xs">Reissue key</button>
            </form>
          </div>
        ) : null}
      </td>
    </tr>
  );
}

async function Inner(props: PageProps<"/license/admin">) {
  await io();
  if (!(await isAdmin())) redirect("/admin");
  const r = (await props.searchParams).r;
  const result = typeof r === "string" ? r : null;
  const rows = await licenseAdminRows();
  const live = rows.filter((x) => x.license?.status === "active");
  const unused = live.reduce((n, x) => n + (x.license?.remaining ?? 0), 0);
  const problems = rows.filter((x) => (x.license?.status === "active" && !x.emailed) || x.drift || x.stuck || (!x.license && x.orderStatus !== "refunded"));
  return (
    <div className="mx-auto max-w-6xl px-5 py-12">
      <p className="text-sm">
        <Link href="/admin" className="underline">
          Admin
        </Link>{" "}
        / Licenses
      </p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Licenses</h1>
      <p className="mt-2 max-w-3xl text-muted">
        Every license order and its credits. Before refunding a license, check its unused reports here: the terms refund unused reports only, and a refund larger than they cover
        sends an alert. <strong>Resend key</strong> emails the same key while a sealed copy is still kept (until it has been both shown and emailed).{" "}
        <strong>Reissue key</strong> replaces a lost or leaked key: credits stay, the old key stops working at once, and the new key is emailed.
      </p>
      <p className="mt-4 text-sm">
        {live.length} active license{live.length === 1 ? "" : "s"} · {unused} unused report{unused === 1 ? "" : "s"} owed
        {problems.length ? <span className="font-medium text-red-700"> · {problems.length} need attention</span> : " · nothing needs attention"}
      </p>
      {result && <pre className="card mt-4 whitespace-pre-wrap p-4 text-sm">{result}</pre>}
      <div className="mt-6 overflow-x-auto">
        <table className="w-full min-w-[980px] text-left text-sm">
          <thead>
            <tr className="border-b border-line">
              <th className="py-2 pr-3 font-medium">Order</th>
              <th className="py-2 pr-3 font-medium">Paid</th>
              <th className="py-2 pr-3 font-medium">Email</th>
              <th className="py-2 pr-3 font-medium">Key</th>
              <th className="py-2 pr-3 font-medium">Credits</th>
              <th className="py-2 pr-3 font-medium">Delivery</th>
              <th className="py-2 font-medium">Support</th>
            </tr>
          </thead>
          <tbody>
            {rows.length ? (
              rows.map((x) => <Row key={x.orderId} x={x} />)
            ) : (
              <tr>
                <td colSpan={7} className="py-6 text-muted">
                  No license orders yet.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

export default function LicenseAdminPage(props: PageProps<"/license/admin">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <Inner {...props} />
    </Suspense>
  );
}
