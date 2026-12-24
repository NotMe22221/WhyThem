import { OG_SIZE, ogCard } from "@/components/marketing/og";

export const alt = "Why does ChatGPT recommend my competitor? What the research says.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return ogCard({
    kicker: "Guide",
    title: "Why does ChatGPT recommend",
    accent: "my competitor?",
    points: ["What AI reads first", "What to fix first, by the evidence"],
    cta: "whythem.dev",
  });
}
