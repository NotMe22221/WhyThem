"use client";
import { CloseIcon } from "@/components/ui/icons";
import { DealInBar } from "@/components/PhDeal";
import type { LaunchDeal } from "@/lib/promos";

const DISMISS_KEY = "wt_ph_dismissed"; // = PH_DISMISS_KEY in lib/site.ts (server-only, so not imported here)

/**
 * Launch bar. Rendered only when PRODUCT_HUNT_URL is set; hidden by CSS unless the head script marked
 * <html data-ph> (inside PH_WINDOW and not dismissed). data-ph="today" shows the launch-day line, "after" the dated one
 * (the launch day is over, so "live today" would no longer be true). It carries "site-chrome", so white-label pages
 * hide it too. No vote counts and no upvote ask: just where to find us and talk to us. During the launch deal's real
 * window (lib/promos.ts HUNTED) the head script also sets <html data-deal>, which shows the deal with its real expiry;
 * the server passes the deal only while Stripe accepts the code (switched on, uses left), so it's gone once used up.
 */
export function LaunchBar({ url, deal }: { url: string; deal: LaunchDeal | null }) {
  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, "1");
    } catch {}
    document.documentElement.removeAttribute("data-ph");
    document.getElementById("main")?.focus();
  }
  return (
    <div className="ph-bar site-chrome no-print border-b border-line bg-surface-muted text-sm" role="region" aria-label="Product Hunt launch">
      <div className="mx-auto flex max-w-6xl items-center gap-2 py-1 pl-5 pr-2">
        <p className="min-w-0 flex-1 py-1.5 leading-snug text-ink-soft">
          <span className="ph-today">We&apos;re live on Product Hunt today.</span>
          <span className="ph-after">We launched on Product Hunt on December 29.</span>{" "}
          <a href={url} target="_blank" rel="noopener" className="font-medium text-foreground underline decoration-line-strong underline-offset-4 hover:decoration-foreground">
            Questions and feedback welcome there.
          </a>
          <DealInBar deal={deal} />
        </p>
        <button type="button" onClick={dismiss} aria-label="Dismiss" className="grid h-11 w-11 shrink-0 place-items-center rounded-md text-muted hover:bg-stone-100 hover:text-foreground">
          <CloseIcon size={16} />
        </button>
      </div>
    </div>
  );
}
