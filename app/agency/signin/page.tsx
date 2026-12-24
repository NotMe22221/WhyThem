import { Suspense } from "react";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import type { NextRequest } from "next/server";
import type { Metadata } from "next";
import { PageLoading } from "@/components/PageLoading";
import { sendMagicLink } from "@/lib/email";
import { rateLimit } from "@/lib/reports";
import { clientKey, freeSpendCapReached } from "@/lib/guards";
import { setAgencySession, signingReady } from "@/lib/session";
import { agenciesForEmail, consumeAgencyLink, createAgencyLink, peekAgencyLink, SIGNIN_TTL_MS, TRIALS_PER_DAY, trialsToday } from "@/lib/agency-auth";

export const metadata: Metadata = { title: "Agency sign-in", robots: { index: false }, referrer: "no-referrer" };

async function requestLink(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const ip = clientKey({ headers: await headers() } as unknown as NextRequest);
  if (email && email.length <= 200 && (await rateLimit(`signin:${email}`, 5, 36e5)) && (await rateLimit(`signin:ip:${ip}`, 20, 36e5))) {
    for (const id of await agenciesForEmail(email)) await sendMagicLink(email, await createAgencyLink({ email, agencyId: id, ttlMs: SIGNIN_TTL_MS }));
  }
  redirect("/agency/signin?sent=1"); // same answer whether or not the email has an account
}

/** The confirm button: uses the one-time link (atomically) and signs in. */
async function confirmLink(formData: FormData) {
  "use server";
  const token = String(formData.get("token") ?? "");
  if (!signingReady()) redirect("/agency/signin?error=config");
  const r = await consumeAgencyLink(token, { trialAllowed: async () => (await trialsToday()) < TRIALS_PER_DAY && !(await freeSpendCapReached()) });
  if (!r.ok) redirect(`/agency/signin?${r.reason === "taken" ? "taken=1" : r.reason === "capacity" ? "full=1" : "expired=1"}`);
  await setAgencySession(r.agencyId);
  redirect("/agency");
}

const Notice = ({ children, tone = "muted" }: { children: React.ReactNode; tone?: "muted" | "error" }) => (
  <p role={tone === "error" ? "alert" : "status"} className={`mt-3 text-sm ${tone === "error" ? "text-red-700" : "text-muted"}`}>
    {children}
  </p>
);

async function SignInInner(props: PageProps<"/agency/signin">) {
  const sp = await props.searchParams;
  const token = typeof sp.token === "string" ? sp.token : null;
  await io(); // per-request: link lookups compare against the current time

  if (token) {
    const link = await peekAgencyLink(token);
    if (link) {
      const trial = link.payload?.kind === "trial";
      return (
        <div className="mx-auto max-w-md px-5 py-20">
          <h1 className="text-2xl font-semibold tracking-tight">{trial ? "Start your free agency trial" : "Sign in to your agency dashboard"}</h1>
          <p className="mt-3 text-[15px] leading-relaxed text-muted">
            {trial
              ? `Confirm to open the WhyThem agency account for ${link.payload!.domain}: 1 free white-label Snapshot report and 5 quick checks, no card needed.`
              : `Signing in as ${link.email}.`}
          </p>
          <form action={confirmLink} className="card mt-6 p-6">
            <input type="hidden" name="token" value={token} />
            <button className="btn-primary w-full">{trial ? "Confirm and open my dashboard" : "Sign in"}</button>
            <p className="mt-3 text-xs text-muted">This link works once. You stay signed in on this device for 30 days.</p>
          </form>
        </div>
      );
    }
  }

  return (
    <div className="mx-auto max-w-md px-5 py-20">
      <h1 className="text-2xl font-semibold tracking-tight">Agency sign-in</h1>
      {(token || sp.expired) && <Notice tone="error">That sign-in link has expired or was already used. Request a new one below.</Notice>}
      {sp.taken && <Notice tone="error">Your agency already has an account. Request a sign-in link with the email it was set up with, or reply to any of our emails.</Notice>}
      {sp.full && <Notice tone="error">Today&apos;s free trials are taken. Your link still works: try it again tomorrow.</Notice>}
      {sp.error === "config" && <Notice tone="error">Sign-in is temporarily unavailable. Please try again later or reply to any of our emails.</Notice>}
      {sp.sent ? (
        <Notice>If that email has an agency account, a sign-in link is on its way. It works once, for 30 minutes. Check spam if you don&apos;t see it.</Notice>
      ) : (
        <form action={requestLink} className="card mt-6 space-y-3 p-6">
          <label htmlFor="signin-email" className="field-label">
            Your email
          </label>
          <input id="signin-email" className="input" type="email" name="email" placeholder="you@agency.com" autoComplete="email" required />
          <button className="btn-primary w-full">Email me a sign-in link</button>
          <p className="text-xs text-muted">Use the email you bought with, or the one your agency account was set up with.</p>
        </form>
      )}
    </div>
  );
}

export default function SignIn(props: PageProps<"/agency/signin">) {
  return (
    <Suspense fallback={<PageLoading />}>
      <SignInInner {...props} />
    </Suspense>
  );
}
