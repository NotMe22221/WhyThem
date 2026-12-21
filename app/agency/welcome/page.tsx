export default function Welcome() {
  return (
    <div className="mx-auto max-w-lg px-5 py-20 text-center">
      <p className="eyebrow">Payment received</p>
      <h1 className="mt-3 text-3xl font-semibold tracking-tight">Your agency account is ready.</h1>
      <p className="mt-4 text-muted">We&apos;ve emailed you a sign-in link (valid for 30 minutes). It can take a minute to arrive — check spam if you don&apos;t see it.</p>
      <a href="/agency/signin" className="btn-ghost mt-8 inline-flex">
        Send a new link
      </a>
    </div>
  );
}
