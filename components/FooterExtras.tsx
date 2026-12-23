import Link from "next/link";
import { cacheLife, cacheTag } from "next/cache";
import { POSTAL_ADDRESS, SUPPORT_EMAIL } from "@/lib/site";
import { listLeaderboards } from "@/lib/leaderboards";

export function FooterExtras() {
  if (!SUPPORT_EMAIL && !POSTAL_ADDRESS) return null;
  return (
    <address className="mt-4 space-y-1 text-sm not-italic">
      {SUPPORT_EMAIL ? (
        <a href={`mailto:${SUPPORT_EMAIL}`} className="inline-flex min-h-6 items-center text-foreground underline decoration-line-strong underline-offset-4 hover:decoration-foreground">
          {SUPPORT_EMAIL}
        </a>
      ) : null}
      {POSTAL_ADDRESS ? <span className="block">{POSTAL_ADDRESS}</span> : null}
    </address>
  );
}

/**
 * Only link the leaderboards once at least one is published (an empty "coming soon" page hurts trust).
 * Cached for an hour so the footer doesn't make every page wait on a database query.
 */
export async function LeaderboardFooterLink({ className }: { className?: string }) {
  "use cache";
  cacheLife("hours");
  cacheTag("leaderboards");
  const published = await listLeaderboards(true).catch(() => []);
  return published.length ? (
    <li>
      <Link href="/ai-leaderboard" className={className}>
        AI leaderboards
      </Link>
    </li>
  ) : null;
}
