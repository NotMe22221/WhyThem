/** Suspense fallback for streamed pages. Tall enough that the footer never jumps up into view while content loads. */
export function PageLoading() {
  return (
    <div className="mx-auto min-h-[100svh] max-w-4xl px-5 py-16 sm:py-20" role="status" aria-busy="true">
      <span className="sr-only">Loading…</span>
      <div aria-hidden className="space-y-4">
        <div className="h-3 w-28 animate-pulse rounded bg-stone-200 motion-reduce:animate-none" />
        <div className="h-9 w-2/3 animate-pulse rounded-md bg-stone-200 motion-reduce:animate-none" />
        <div className="h-4 w-1/2 animate-pulse rounded bg-stone-200/80 motion-reduce:animate-none" />
        <div className="!mt-10 h-44 animate-pulse rounded-xl bg-stone-100 motion-reduce:animate-none" />
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="h-24 animate-pulse rounded-xl bg-stone-100 motion-reduce:animate-none" />
          <div className="h-24 animate-pulse rounded-xl bg-stone-100 motion-reduce:animate-none" />
          <div className="h-24 animate-pulse rounded-xl bg-stone-100 motion-reduce:animate-none" />
        </div>
      </div>
    </div>
  );
}
