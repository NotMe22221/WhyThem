import { OG_SIZE, ogCard } from "@/components/marketing/og";

export const alt = "Does llms.txt work? What the evidence says.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return ogCard({
    kicker: "Research",
    title: "Does llms.txt work?",
    accent: "What the evidence says.",
    points: ["The evidence so far", "Sources linked"],
    cta: "whythem.dev",
  });
}
