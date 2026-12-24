import { NextRequest } from "next/server";
import { appUrl } from "@/lib/env";
import { ensureShareToken, getReport, kickoff, reportAccess } from "@/lib/reports";
import { firstAnswers } from "@/lib/teaser";

export const maxDuration = 800;

const RUNNING = ["queued", "site_analysis", "prompting", "running_engines", "extracting", "scoring", "recommending"];

/**
 * Status/progress for the live progress UI. Also self-heals a stalled run.
 * Owner polls (the owner token) also get, while the report builds:
 * - firstAnswers: up to 3 of the newest engine answers, with a quick "names you" text match;
 * - shareUrl: the read-only ?s= link, for "Send the link to a teammate".
 * Polls with the read-only share token never get either.
 * whiteLabel: true on agency reports, for any token, so the build page hides WhyThem's chrome even where the page
 * didn't pass it to ProgressView.
 */
export async function GET(req: NextRequest, ctx: RouteContext<"/api/report/[id]">) {
  const { id } = await ctx.params;
  const r = await getReport(id);
  // The progress poller sends whichever token the page was opened with (owner or read-only share token) as ?t=.
  const t = req.nextUrl.searchParams.get("t");
  const access = r ? reportAccess(r, t, t) : null;
  if (!r || !access) return Response.json({ error: "Not found" }, { status: 404 });
  const running = RUNNING.includes(r.status);
  const stalled = running && (!r.lockedUntil || new Date(r.lockedUntil) < new Date()) && r.attempts < 4;
  if (stalled) await kickoff(r.id);
  const owner = access === "owner" && running;
  const [answers, shareUrl] = owner
    ? await Promise.all([
        firstAnswers(r).catch((e) => {
          console.error("[first-answers]", e);
          return [];
        }),
        ensureShareToken(r)
          .then((s) => `${appUrl}/${r.kind === "teaser" ? "t" : "r"}/${r.id}?s=${encodeURIComponent(s)}`)
          .catch(() => null),
      ])
    : [[], null];
  return Response.json(
    {
      status: r.status,
      progress: r.progress,
      error: r.status === "failed" ? "Something went wrong while building this report." : null,
      ...(answers.length ? { firstAnswers: answers } : {}),
      ...(shareUrl ? { shareUrl } : {}),
      ...(r.whiteLabel ? { whiteLabel: true } : {}),
    },
    { headers: { "x-whythem-version": (process.env.VERCEL_GIT_COMMIT_SHA ?? "local").slice(0, 7), "cache-control": "no-store" } },
  );
}
