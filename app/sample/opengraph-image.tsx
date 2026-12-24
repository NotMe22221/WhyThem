import { OG_SIZE, ogCard } from "@/components/marketing/og";

export const alt = "A complete WhyThem Pro Report example: who AI recommends, the pages it cites, and a ranked fix plan.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return ogCard({
    kicker: "Sample report",
    title: "A complete Pro Report,",
    accent: "start to finish.",
    points: ["Who AI recommends", "Pages AI cites", "Every raw answer", "Ranked fix plan"],
    cta: "Read it free at whythem.dev/sample",
  });
}
