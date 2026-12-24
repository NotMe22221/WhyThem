import { OG_SIZE, ogCard } from "@/components/marketing/og";

export const alt = "What does an AI visibility (GEO) audit cost in 2026?";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return ogCard({
    kicker: "Guide",
    title: "What does an AI visibility",
    accent: "(GEO) audit cost in 2026?",
    points: ["Price bands at a glance", "What you should get at each price"],
    cta: "whythem.dev",
  });
}
