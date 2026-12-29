"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { IconCheck, IconClock, IconLock } from "@/components/app/icons";
import { Spinner } from "@/components/app/checkout-parts";
import { LICENSE_SESSION_KEY } from "@/lib/offer-copy";

type Tier = "snapshot" | "pro";
type View = {
  tier: Tier;
  total: number;
  remaining: number;
  status: "active" | "void";
  last4: string;
  createdAt: string;
  note: string | null;
  redemptions: { domain: string; date: string }[];
};

const tierName = (t: Tier) => (t === "pro" ? "Pro Report" : "Snapshot");
const day = (iso: string) => new Date(iso).toLocaleDateString("en-US", { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });

/** Hand the key to checkout through sessionStorage (this tab only), never the URL, then open checkout for its tier. */
function useRunWith() {
  const router = useRouter();
  return (key: string, tier: Tier) => {
    try {
      sessionStorage.setItem(LICENSE_SESSION_KEY, key);
    } catch {}
    router.push(`/checkout?tier=${tier}&license=1`);
  };
}

function CopyButton({ text, label = "Copy key" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className="btn-ghost btn-sm shrink-0"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 2000);
        } catch {}
      }}
    >
      {done ? <IconCheck className="h-4 w-4" /> : null}
      {done ? "Copied" : label}
      <span className="sr-only" aria-live="polite">
        {done ? " Key copied to the clipboard" : ""}
      </span>
    </button>
  );
}

function KeyBox({ k }: { k: string }) {
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-foreground bg-white p-4">
      <code className="min-w-0 flex-1 font-mono text-lg font-semibold tracking-wider break-all sm:text-xl" aria-label="Your license key">
        {k}
      </code>
      <CopyButton text={k} />
    </div>
  );
}

/**
 * One reveal request per attempt, shared by every caller: the server hands the key out once, so an effect that runs
 * twice (React's development double-mount, a re-render) must not spend it on a request whose answer is thrown away.
 */
type RevealReply = {
  error?: string;
  pending?: boolean;
  key?: string;
  shown?: boolean;
  tier: Tier;
  total: number;
  remaining: number;
  last4: string;
  label: string;
  email: string | null;
  emailed?: boolean;
};
const reveals = new Map<string, Promise<{ res: Response | null; data: RevealReply | null }>>();
function revealOnce(o: string, rt: string, attempt: number) {
  const k = `${o}:${attempt}`;
  let p = reveals.get(k);
  if (!p) {
    p = (async () => {
      const res = await fetch("/api/license/reveal", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ o, rt }) }).catch(() => null);
      const data = res ? ((await res.json().catch(() => null)) as RevealReply | null) : null;
      return { res, data };
    })();
    reveals.set(k, p);
  }
  return p;
}

/** The page Stripe returns to: reveal the key once (never shown here again), or wait for the payment. */
export function LicenseReveal({ orderId, token }: { orderId: string; token: string }) {
  const [state, setState] = useState<
    | { s: "loading" }
    | { s: "pending"; label: string }
    | { s: "key"; key: string; tier: Tier; total: number; label: string; email: string | null; emailed: boolean }
    | { s: "shown"; tier: Tier; total: number; remaining: number; last4: string; label: string; email: string | null; emailed: boolean }
    | { s: "error"; message: string }
  >({ s: "loading" });
  const tries = useRef(0);
  const runWith = useRunWith();

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function load() {
      const { res, data } = await revealOnce(orderId, token, tries.current);
      if (stop) return;
      if (!res || !data) return setState({ s: "error", message: "We couldn't reach the server. Refresh this page in a moment; your key is also on its way by email." });
      if (!res.ok) return setState({ s: "error", message: data.error ?? "This link isn't valid." });
      if (data.pending) {
        setState({ s: "pending", label: data.label });
        // The payment is usually recorded within seconds; keep checking for about two minutes.
        if (tries.current++ < 40) timer = setTimeout(load, 3000);
        return;
      }
      // The key can only be revealed once: take the one-time token out of the address bar and history.
      try {
        window.history.replaceState(null, "", "/license/new");
      } catch {}
      const emailed = !!data.emailed;
      if (data.key) setState({ s: "key", key: data.key, tier: data.tier, total: data.total, label: data.label, email: data.email, emailed });
      else setState({ s: "shown", tier: data.tier, total: data.total, remaining: data.remaining, last4: data.last4, label: data.label, email: data.email, emailed });
    }
    void load();
    return () => {
      stop = true;
      if (timer) clearTimeout(timer);
    };
  }, [orderId, token]);

  if (state.s === "loading" || state.s === "pending")
    return (
      <div role="status" aria-live="polite">
        <p className="badge gap-1.5">
          <IconClock className="h-3.5 w-3.5" /> {state.s === "pending" ? "Waiting for Stripe" : "Loading"}
        </p>
        <h1 className="mt-4 text-3xl font-semibold tracking-tight text-balance">{state.s === "pending" ? "Thanks! Confirming your payment…" : "Getting your license key…"}</h1>
        <p className="mt-3 flex items-center gap-2 text-[15px] leading-relaxed text-muted">
          <Spinner /> Card payments take a few seconds. Your key appears here, and we email it to you too.
        </p>
      </div>
    );
  if (state.s === "error")
    return (
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-balance">Your license</h1>
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800">
          {state.message}
        </p>
        <p className="mt-6 text-sm text-muted">
          Have your key? <a href="/license" className="btn-link">Check it here</a>.
        </p>
      </div>
    );
  const tier = state.tier;
  return (
    <div>
      <p className="badge-accent gap-1.5">
        <IconCheck className="h-3.5 w-3.5" /> Payment received
      </p>
      <h1 className="mt-4 text-3xl font-semibold tracking-tight text-balance">Your {state.label}</h1>
      {state.s === "key" ? (
        <>
          <p className="mt-3 text-[15px] leading-relaxed text-muted">
            This key is worth {state.total} {tierName(tier)}s. <span className="font-medium text-foreground">Copy it now: this page shows it only once.</span>{" "}
            {state.emailed ? `We've also emailed it to ${state.email ?? "you"}.` : `We're also sending it to ${state.email ?? "you"} by email.`}
          </p>
          <div className="mt-6">
            <KeyBox k={state.key} />
          </div>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="btn-primary" onClick={() => runWith(state.key, tier)}>
              Run a report with this license
            </button>
            <a href="/license" className="btn-ghost">
              Check reports left
            </a>
          </div>
        </>
      ) : (
        <>
          <p className="mt-3 text-[15px] leading-relaxed text-muted">
            Your key (ending {state.last4}) was already shown on this page once{state.emailed ? `, and emailed to ${state.email ?? "you"}` : `; we're also sending it to ${state.email ?? "you"} by email`}. {state.remaining} of {state.total} reports left. Lost it? Reply to your license email and we&apos;ll issue a replacement key.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="/license" className="btn-primary">
              Use or check your key
            </a>
          </div>
        </>
      )}
      <ul className="mt-8 space-y-2.5 text-sm leading-relaxed text-muted">
        <li className="flex gap-2.5">
          <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <span>Never expires while WhyThem operates. Use it on any website: yours, a client&apos;s, one you&apos;re evaluating.</span>
        </li>
        <li className="flex gap-2.5">
          <IconCheck className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
          <span>To use it: start a report at checkout, then on the &ldquo;Review and pay&rdquo; step choose &ldquo;Have a license key?&rdquo;. The report link goes to the email you enter there.</span>
        </li>
        <li className="flex gap-2.5">
          <IconLock className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Treat it like a password: anyone with the key can run reports with it. Share it only with your team or a client. We store only a fingerprint, so we can&apos;t show it again; if you lose it, we can replace it (the old key then stops working).</span>
        </li>
      </ul>
    </div>
  );
}

/** /license: paste a key (POSTed, never put in the URL) to see what's left and where it was used. */
export function LicenseLookup() {
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<{ key: string; view: View } | null>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const resultRef = useRef<HTMLHeadingElement>(null);
  const runWith = useRunWith();

  // Arriving from the success page or checkout in the same tab: the key is already here.
  useEffect(() => {
    let k: string | null = null;
    try {
      k = sessionStorage.getItem(LICENSE_SESSION_KEY);
    } catch {}
    if (!k) return;
    const v = k;
    const t = setTimeout(() => setKey(v), 0);
    return () => clearTimeout(t);
  }, []);
  useEffect(() => {
    if (error) errorRef.current?.focus();
  }, [error]);
  useEffect(() => {
    if (found) resultRef.current?.focus();
  }, [found]);

  async function lookup(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    const res = await fetch("/api/license/lookup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }) }).catch(() => null);
    const data = res ? await res.json().catch(() => null) : null;
    setBusy(false);
    if (!res || !data) return setError("We couldn't reach the server. Please try again.");
    if (!res.ok) {
      setFound(null);
      return setError(data.error ?? "That key didn't work.");
    }
    setFound({ key: data.key, view: data.license });
    setKey(data.key);
  }

  const v = found?.view;
  return (
    <div>
      <form onSubmit={lookup} className="card max-w-xl space-y-4 p-5 sm:p-6">
        <div>
          <label htmlFor="lic-key" className="field-label">
            License key
          </label>
          <input
            id="lic-key"
            className="input font-mono tracking-wider"
            value={key}
            onChange={(e) => setKey(e.target.value)}
            placeholder="WTL-XXXX-XXXX-XXXX-XXXX"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            aria-invalid={!!error || undefined}
            aria-describedby={error ? "lic-error" : undefined}
          />
        </div>
        {error && (
          <p id="lic-error" ref={errorRef} tabIndex={-1} role="alert" className="rounded-lg bg-red-50 px-3 py-2.5 text-sm text-red-800 outline-none">
            {error}
          </p>
        )}
        <button className="btn-primary w-full sm:w-auto aria-disabled:cursor-wait aria-disabled:opacity-70" aria-disabled={busy || undefined}>
          {busy && <Spinner />}
          {busy ? "Checking…" : "Check my license"}
        </button>
      </form>

      {found && v && (
        <section className="card mt-6 max-w-xl p-5 sm:p-6" aria-labelledby="lic-h">
          <div className="flex flex-wrap items-baseline justify-between gap-3">
            <h2 id="lic-h" ref={resultRef} tabIndex={-1} className="text-base font-semibold outline-none">
              {tierName(v.tier)} license
            </h2>
            {v.status === "void" ? <span className="badge-danger">Not active</span> : <span className="badge-success">Active</span>}
          </div>
          <p className="mt-3 text-4xl font-semibold tracking-tight tabular-nums">
            {v.remaining}
            <span className="ml-2 text-base font-normal tracking-normal text-muted">of {v.total} reports left</span>
          </p>
          <p className="mt-1 text-sm text-muted">Bought {day(v.createdAt)} · never expires</p>
          {v.note && <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{v.note}</p>}
          <div className="mt-5 flex flex-wrap gap-3">
            {v.status === "active" && v.remaining > 0 && (
              <button type="button" className="btn-primary" onClick={() => runWith(found.key, v.tier)}>
                Run a report with this license
              </button>
            )}
            <CopyButton text={found.key} />
          </div>
          <h3 className="mt-7 border-t border-line pt-5 text-sm font-semibold">Used on</h3>
          {v.redemptions.length ? (
            <ul className="mt-3 divide-y divide-line text-sm">
              {v.redemptions.map((r, i) => (
                <li key={`${r.domain}-${i}`} className="flex justify-between gap-3 py-2">
                  <span className="min-w-0 truncate font-medium">{r.domain}</span>
                  <span className="shrink-0 tabular-nums text-muted">{day(r.date)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted">No reports run yet.</p>
          )}
          <p className="mt-5 text-xs leading-relaxed text-muted">Report links go to the email entered when each report was run; this page shows only the website and the date.</p>
        </section>
      )}
    </div>
  );
}
