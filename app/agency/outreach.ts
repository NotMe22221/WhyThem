/**
 * Prospecting kit for agencies: the measured facts of a finished check, and outreach messages built only from them.
 * Pure (no DB, no Next APIs) so the numbers are unit-tested against what the quick-check page shows
 * (tests/agency-outreach.test.ts). Same formulas as app/t/[id]/page.tsx's headline.
 */
import { ENGINE_LABELS, type EngineId } from "@/lib/engines/types";

/** The parts of stored metrics this needs (read defensively: older rows may lack fields). */
export type FactsMetrics = {
  site?: { brandName?: string };
  overall?: { mentionRate?: number; answersTotal?: number; promptsTotal?: number };
  brands?: { name: string; isTarget?: boolean; mentionRate: number }[];
  engines?: Record<string, unknown>;
};

export type CheckFacts = {
  brand: string;
  /** Questions asked and answers collected (questions × engines that answered). */
  questions: number;
  answers: number;
  /** Answers that mentioned the brand. */
  mentioned: number;
  /** The most-mentioned other brand, with its count over the same answers. */
  rival: { name: string; mentioned: number } | null;
  engines: string[];
};

/** Plain engine names for prose ("ChatGPT", not "ChatGPT (app)"); the app and API versions of one engine count once. */
const label = (e: string) => (e === "google_aio" ? "Google AI Overviews" : (ENGINE_LABELS[e as EngineId]?.short ?? e));

export function checkFacts(m: FactsMetrics | null | undefined, fallbackBrand: string): CheckFacts | null {
  const answers = m?.overall?.answersTotal ?? 0;
  if (!m || answers <= 0) return null;
  const rivalRow = (m.brands ?? []).filter((b) => !b.isTarget)[0];
  return {
    brand: m.site?.brandName || fallbackBrand,
    questions: m.overall?.promptsTotal ?? 0,
    answers,
    mentioned: Math.round((m.overall?.mentionRate ?? 0) * answers),
    rival: rivalRow ? { name: rivalRow.name, mentioned: Math.round(rivalRow.mentionRate * answers) } : null,
    engines: [...new Set(Object.keys(m.engines ?? {}).map(label))],
  };
}

/** "ChatGPT", "ChatGPT and Perplexity", "ChatGPT, Gemini and Perplexity". */
export function joinList(xs: string[]) {
  if (xs.length <= 1) return xs[0] ?? "";
  return `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`;
}

export type Sender = { agencyName: string; bookingUrl?: string | null; contactEmail?: string | null };

/** The one-line measured finding both messages share. */
export function findingLine(f: CheckFacts) {
  const asked = `I asked ${joinList(f.engines) || "AI assistants"} ${f.questions} question${f.questions === 1 ? "" : "s"} your buyers ask.`;
  const you = f.mentioned === 0 ? `${f.brand} didn't come up in any of the ${f.answers} answers` : `${f.brand} came up in ${f.mentioned} of ${f.answers} answers`;
  const them = f.rival ? `; ${f.rival.name} in ${f.rival.mentioned}` : "";
  return `${asked} ${you}${them}.`;
}

function signature(s: Sender) {
  return [s.agencyName, s.contactEmail, s.bookingUrl ? `Book a call: ${s.bookingUrl}` : null].filter(Boolean).join("\n");
}

export function outreachEmail(f: CheckFacts, link: string, s: Sender) {
  const subject = f.rival && f.rival.mentioned > f.mentioned ? `AI recommends ${f.rival.name} over ${f.brand}` : `What AI says when buyers ask about ${f.brand}`;
  const body = [
    "Hi,",
    "",
    findingLine(f),
    "",
    `Results, with the questions and answers: ${link}`,
    "",
    s.bookingUrl ? "Happy to walk you through what would change that. Worth a 15-minute call?" : "Happy to walk you through what would change that. Worth a quick reply?",
    "",
    signature(s),
  ].join("\n");
  return { subject, body };
}

export function linkedInDm(f: CheckFacts, link: string, s: Sender) {
  return [`Hi, ${findingLine(f)} Results: ${link}`, s.bookingUrl ? `Worth a 15-minute call? ${s.bookingUrl}` : "Want me to walk you through it?", `${s.agencyName}`].join("\n\n");
}

export function mailtoHref(to: string, subject: string, body: string) {
  return `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

/** The "Email to client" draft for a finished report: the read-only links only (never the owner link), signed by the agency. */
export function clientEmail(o: { brand: string; kind: "teaser" | "snapshot" | "pro" | string; clientLink: string; planLink?: string | null; sender: Sender }) {
  const what = o.kind === "teaser" ? "AI visibility check" : "AI visibility report";
  const subject = `${o.brand}: your ${what}`;
  const body = [
    "Hi,",
    "",
    `Here is your ${what}: what ChatGPT, Perplexity and other AI assistants say when your buyers ask, and who they recommend instead.`,
    "",
    `Report: ${o.clientLink}`,
    ...(o.planLink ? [`Action plan: ${o.planLink}`] : []),
    "",
    o.sender.bookingUrl ? `Happy to walk you through it: ${o.sender.bookingUrl}` : "Happy to walk you through it.",
    "",
    signature({ ...o.sender, bookingUrl: null }),
  ].join("\n");
  return { subject, body };
}
