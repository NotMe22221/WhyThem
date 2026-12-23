import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "WhyThem: AI search visibility reports",
    short_name: "WhyThem",
    description: "See who ChatGPT, Perplexity, Gemini, Claude and Google AI Overviews recommend instead of you, and what to fix.",
    start_url: "/",
    display: "browser",
    background_color: "#fbfaf8",
    theme_color: "#14161a",
    icons: [{ src: "/logo-512.png", sizes: "512x512", type: "image/png" }],
  };
}
