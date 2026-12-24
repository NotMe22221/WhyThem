import { OG_SIZE, ogCard } from "@/components/marketing/og";
import { TIERS } from "@/lib/pipeline/presets";
import { dollars } from "@/lib/ladder";

export const alt = "White-label AI visibility (GEO) audits for agencies, under your own logo.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  const perReport = TIERS.agency10.priceCents / TIERS.agency10.credits;
  return ogCard({
    kicker: "For agencies",
    title: "White-label AI visibility audits,",
    accent: "under your logo.",
    points: [`${dollars(perReport)} a report in a 10-pack`, "One free trial report", "No monthly fee"],
    cta: "whythem.dev/agencies",
  });
}
