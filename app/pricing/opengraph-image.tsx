import { OG_SIZE, ogCard } from "@/components/marketing/og";

export const alt = "WhyThem pricing: one-time AI visibility reports, no subscription, 7-day money-back guarantee.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return ogCard({
    kicker: "Pricing",
    title: "One report. One price.",
    accent: "No subscription.",
    points: ["Free check", "Snapshot", "Pro Report", "Done-for-you"],
    cta: "Pay once, keep the report \u00b7 whythem.dev/pricing",
  });
}
