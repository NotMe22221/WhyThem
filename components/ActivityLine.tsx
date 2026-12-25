import { getActivity } from "@/lib/activity";

/** "12 free checks run in the last 24 hours · Last report bought 3 hours ago", from the database; nothing when too small. */
export async function ActivityLine({ className = "" }: { className?: string }) {
  const a = await getActivity();
  const parts = [a.checks, a.lastBought].filter((x): x is string => !!x);
  if (!parts.length) return null;
  return (
    <ul className={`flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted ${className}`} aria-label="Recent activity">
      {parts.map((p) => (
        <li key={p} className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          {p}
        </li>
      ))}
    </ul>
  );
}
