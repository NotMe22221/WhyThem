"use client";

export default function Error({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg px-5 py-24 text-center">
      <p className="eyebrow">Something went wrong</p>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">We couldn&apos;t load this page.</h1>
      <p className="mt-3 text-sm text-muted">It&apos;s on our side, not yours. Please try again in a minute. If you paid for a report, it&apos;s safe — the link in your email will work once we&apos;re back.</p>
      <button onClick={() => reset()} className="btn-primary mt-8">
        Try again
      </button>
    </div>
  );
}
