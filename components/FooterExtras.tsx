import Link from "next/link";
import { io } from "next/cache";
import { POSTAL_ADDRESS, SUPPORT_EMAIL } from "@/lib/site";
import { listLeaderboards } from "@/lib/leaderboards";

export function FooterExtras() {
  if (!SUPPORT_EMAIL && !POSTAL_ADDRESS) return null;
  return (
    <p className="mt-1 text-xs">
      {SUPPORT_EMAIL ? <a href={`mailto:${SUPPORT_EMAIL}`} className="hover:text-foreground">{SUPPORT_EMAIL}</a> : null}
      {SUPPORT_EMAIL && POSTAL_ADDRESS ? " · " : null}
      {POSTAL_ADDRESS}
    </p>
  );
}

/** Only link the leaderboards once at least one is published (an empty "coming soon" page hurts trust). */
export async function LeaderboardFooterLink() {
  await io();
  const published = await listLeaderboards(true).catch(() => []);
  return published.length ? <Link href="/ai-leaderboard">AI leaderboards</Link> : null;
}
