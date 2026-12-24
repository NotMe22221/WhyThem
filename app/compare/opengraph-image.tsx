import { OG_SIZE, ogCard } from "@/components/marketing/og";

export const alt = "AI visibility tools compared: monitoring tools and one-time reports.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return ogCard({
    kicker: "Comparison",
    title: "AI visibility tools",
    accent: "compared.",
    points: ["Comparison table, Dec 2026", "Which one fits you"],
    cta: "whythem.dev/compare",
  });
}
