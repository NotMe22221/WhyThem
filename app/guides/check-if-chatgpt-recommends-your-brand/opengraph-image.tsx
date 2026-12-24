import { OG_SIZE, ogCard } from "@/components/marketing/og";

export const alt = "Guide: how to check if ChatGPT recommends your brand.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return ogCard({
    kicker: "Guide",
    title: "How do I check if ChatGPT",
    accent: "recommends my brand?",
    points: ["A 5-step manual test", "Do it yourself, free"],
    cta: "whythem.dev",
  });
}
