import { OG_SIZE, ogCard } from "@/components/marketing/og";

export const alt = "Free AI visibility checker: see who ChatGPT recommends instead of you.";
export const size = OG_SIZE;
export const contentType = "image/png";

export default async function Image() {
  return ogCard({
    kicker: "Free tool",
    title: "Free AI visibility checker:",
    accent: "who does AI recommend?",
    points: ["5 buyer questions", "2 AI engines", "About 60 seconds", "No sign-up"],
    cta: "Run it at whythem.dev",
  });
}
