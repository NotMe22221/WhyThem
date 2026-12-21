export function PageLoading() {
  return (
    <div className="mx-auto max-w-4xl px-5 py-20" aria-busy>
      <div className="h-3 w-32 animate-pulse rounded bg-stone-200" />
      <div className="mt-4 h-8 w-2/3 animate-pulse rounded bg-stone-200" />
      <div className="mt-8 h-40 animate-pulse rounded-2xl bg-stone-100" />
    </div>
  );
}
