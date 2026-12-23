/**
 * Faithful, static renditions of parts of the WhyThem report, filled with clearly labelled example data
 * (a fictional brand, "Zenlead", and fictional competitors). Used on marketing pages to show the product.
 * Never present these numbers as a real customer's results.
 */
import { CheckIcon } from "@/components/ui/icons";

const SOV = [
  { name: "Northwind", sov: 17, chatgpt: 73, gemini: 80, perplexity: 76 },
  { name: "Globex", sov: 16, chatgpt: 76, gemini: 75, perplexity: 74 },
  { name: "Initech", sov: 16, chatgpt: 70, gemini: 69, perplexity: 73 },
  { name: "Umbrella Co", sov: 15, chatgpt: 75, gemini: 67, perplexity: 63 },
  { name: "Zenlead", sov: 8, chatgpt: 27, gemini: 40, perplexity: 37, you: true },
];
const MAX_SOV = 17;

export function ExampleLabel({ children = "Example report · fictional brand" }: { children?: React.ReactNode }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-line bg-white px-2.5 py-1 text-xs font-medium whitespace-nowrap text-muted">
      <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-amber-500" />
      {children}
    </span>
  );
}

function Dial({ score }: { score: number }) {
  const r = 30;
  const c = 2 * Math.PI * r;
  return (
    <svg viewBox="0 0 76 76" className="h-[76px] w-[76px] -rotate-90" aria-hidden>
      <circle cx="38" cy="38" r={r} fill="none" stroke="#ece8e2" strokeWidth="7" />
      <circle cx="38" cy="38" r={r} fill="none" stroke="#b45309" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(score / 100) * c} ${c}`} />
    </svg>
  );
}

/** Hero: the executive scorecard and share of voice, as they appear at the top of a report. */
export function ScorecardPreview({ agency }: { agency?: { name: string; color: string } } = {}) {
  return (
    <figure className="relative">
      <div className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(20,22,26,0.04),0_12px_40px_-12px_rgba(20,22,26,0.16)]">
        <div className="flex items-center justify-between gap-3 border-b border-line bg-surface-muted/60 px-5 py-3">
          {agency ? (
            <p className="flex min-w-0 items-center gap-2 text-[13px] font-semibold">
              <span aria-hidden className="grid h-6 w-6 shrink-0 place-items-center rounded-md text-[11px] text-white" style={{ background: agency.color }}>
                {agency.name.split(" ").map((w) => w[0]).join("").slice(0, 2)}
              </span>
              <span className="truncate">
                {agency.name} <span className="font-normal text-muted">· report for Zenlead</span>
              </span>
            </p>
          ) : (
            <p className="truncate text-[13px] font-medium">
              Zenlead <span className="font-normal text-muted">· AI visibility report</span>
            </p>
          )}
          <ExampleLabel>Example data</ExampleLabel>
        </div>

        <div className="p-5">
          <div className="flex items-center gap-4">
            <div className="relative shrink-0">
              <Dial score={40} />
              <p className="absolute inset-0 grid place-items-center text-xl font-semibold tabular-nums">40</p>
            </div>
            <div className="min-w-0">
              <p className="text-[13px] font-medium text-amber-800">In the conversation · 40/100</p>
              <p className="mt-1 text-[17px] leading-snug font-semibold tracking-tight">AI recommends Northwind 2.2× more often than you</p>
            </div>
          </div>

          <dl className="mt-5 grid grid-cols-3 divide-x divide-line rounded-xl border border-line">
            {[
              ["Mentioned in", "36%", "of AI answers"],
              ["Share of voice", "8%", "vs Northwind 17%"],
              ["Questions won", "2/28", "buyer questions"],
            ].map(([k, v, s]) => (
              <div key={k} className="min-w-0 px-2.5 py-3 sm:px-3">
                <dt className="text-[11px] whitespace-nowrap text-muted sm:text-xs">{k}</dt>
                <dd className="mt-0.5 text-xl font-semibold tracking-tight tabular-nums">{v}</dd>
                <dd className="text-[11px] leading-snug text-muted sm:text-xs">{s}</dd>
              </div>
            ))}
          </dl>

          <p className="mt-6 text-xs font-medium text-muted">Who AI recommends instead · share of voice</p>
          <ul className="mt-3 space-y-2.5">
            {SOV.map((b) => (
              <li key={b.name} className="grid grid-cols-[96px_1fr_36px] items-center gap-3 text-[13px]">
                <span className={`truncate ${b.you ? "font-semibold" : ""}`}>
                  {b.name}
                  {b.you ? <span className="font-normal text-muted"> (you)</span> : null}
                </span>
                <span className="h-2 overflow-hidden rounded-full bg-stone-100">
                  <span
                    className={`block h-full rounded-full ${b.you ? "bg-accent" : "bg-stone-400"}`}
                    style={{ width: `${(b.sov / MAX_SOV) * 100}%`, ...(b.you && agency ? { background: agency.color } : {}) }}
                  />
                </span>
                <span className={`text-right tabular-nums ${b.you ? "font-semibold" : "text-muted"}`}>{b.sov}%</span>
              </li>
            ))}
          </ul>

          <div className="mt-6 flex items-start gap-3 rounded-xl bg-accent-soft/70 px-4 py-3">
            <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-accent text-white">
              <CheckIcon size={12} />
            </span>
            <p className="text-[13px] leading-snug">
              <span className="block font-semibold">Start with: get onto the &ldquo;best of&rdquo; list AI reads most</span>
              <span className="mt-0.5 block text-muted">High impact · the list is cited in 177 AI answers</span>
            </p>
          </div>
        </div>
      </div>
    </figure>
  );
}

/** "Who gets recommended instead": the per-engine table. */
export function WhoWinsPreview() {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-[0_1px_2px_rgba(20,22,26,0.04)]">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <p className="truncate text-[13px] font-medium">Who gets recommended instead</p>
        <ExampleLabel>Example data</ExampleLabel>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-[13px] tabular-nums">
          <thead>
            <tr className="text-xs text-muted">
              <th scope="col" className="px-4 py-2.5 font-medium">Brand</th>
              <th scope="col" className="px-2 py-2.5 font-medium">Share of voice</th>
              <th scope="col" className="py-2.5 pr-4 pl-2 text-right font-medium sm:px-2">ChatGPT</th>
              <th scope="col" className="hidden px-2 py-2.5 text-right font-medium sm:table-cell">Gemini</th>
              <th scope="col" className="hidden py-2.5 pr-4 pl-2 text-right font-medium sm:table-cell">Perplexity</th>
            </tr>
          </thead>
          <tbody>
            {SOV.map((b) => (
              <tr key={b.name} className={`border-t border-line ${b.you ? "bg-accent-soft/50" : ""}`}>
                <th scope="row" className={`px-4 py-2.5 text-left ${b.you ? "font-semibold" : "font-normal"}`}>
                  {b.name}
                  {b.you ? <span className="font-normal text-muted"> (you)</span> : null}
                </th>
                <td className="px-2 py-2.5">
                  <span className="flex items-center gap-2">
                    <span className="h-1.5 w-16 overflow-hidden rounded-full bg-stone-100">
                      <span className={`block h-full rounded-full ${b.you ? "bg-accent" : "bg-stone-400"}`} style={{ width: `${(b.sov / MAX_SOV) * 100}%` }} />
                    </span>
                    {b.sov}%
                  </span>
                </td>
                <td className="py-2.5 pr-4 pl-2 text-right sm:px-2">{b.chatgpt}%</td>
                <td className="hidden px-2 py-2.5 text-right sm:table-cell">{b.gemini}%</td>
                <td className="hidden py-2.5 pr-4 pl-2 text-right sm:table-cell">{b.perplexity}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** "Where AI gets its information": citations by source type plus one outreach row. */
export function SourcesPreview() {
  const types: [string, number, boolean?][] = [
    ["Reddit", 18],
    ["Competitor sites", 18],
    ["Review sites", 17],
    ["Listicles & comparisons", 16],
    ["YouTube", 14],
    ["Your site", 3, true],
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-[0_1px_2px_rgba(20,22,26,0.04)]">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <p className="truncate text-[13px] font-medium">Where AI gets its information</p>
        <ExampleLabel>Example data</ExampleLabel>
      </div>
      <div className="grid gap-5 p-4 sm:grid-cols-[minmax(0,1fr)_200px]">
        <div>
        <p className="text-xs text-muted">Citations by source type</p>
        <ul className="mt-3 space-y-2">
          {types.map(([t, n, you]) => (
            <li key={t} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 text-[13px]">
              <span className={you ? "font-semibold" : ""}>{t}</span>
              <span className="tabular-nums text-muted">{n}%</span>
              <span className="col-span-2 h-1.5 overflow-hidden rounded-full bg-stone-100">
                <span className={`block h-full rounded-full ${you ? "bg-accent" : "bg-stone-400"}`} style={{ width: `${(n / 18) * 100}%` }} />
              </span>
            </li>
          ))}
        </ul>
        </div>
        <div className="self-start rounded-lg border border-line p-3">
          <p className="text-xs text-muted">Outreach list · page AI cites that leaves you out</p>
          <p className="mt-1 text-[13px] font-medium">11 Best Tools for 2026 (demo listicle)</p>
          <p className="mt-0.5 text-xs text-muted">Mentions Northwind, Initech, Globex · cited 177×</p>
          <p className="mt-2">
            <span className="badge-accent">Pitch inclusion</span>
          </p>
        </div>
      </div>
    </div>
  );
}

/** The action plan: dated tasks you can tick off. */
export function PlanPreview() {
  const tasks: [string, string, boolean][] = [
    ["Answer your buyers' questions on your site", "Medium impact · Small effort · due Dec 23", true],
    ["Get onto the \u201cbest of\u201d list AI reads most", "High impact · Medium effort · due Jan 21", false],
    ["Strengthen your review-site profiles", "High impact · Medium effort · due Jan 30", false],
  ];
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-white shadow-[0_1px_2px_rgba(20,22,26,0.04)]">
      <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <p className="truncate text-[13px] font-medium">Zenlead: AI visibility plan</p>
        <ExampleLabel>Example data</ExampleLabel>
      </div>
      <div className="p-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium">1 of 8 done</span>
          <span className="tabular-nums text-muted">13%</span>
        </div>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-stone-100">
          <div className="h-full w-[13%] rounded-full bg-accent" />
        </div>
        <ul className="mt-4 space-y-2">
          {tasks.map(([t, meta, done]) => (
            <li key={t} className="flex items-start gap-3 rounded-lg border border-line p-3">
              <span
                aria-hidden
                className={`mt-0.5 grid h-4.5 w-4.5 shrink-0 place-items-center rounded border ${done ? "border-accent bg-accent text-white" : "border-line-strong bg-white"}`}
              >
                {done ? <CheckIcon size={12} /> : null}
              </span>
              <span className="min-w-0">
                <span className={`block text-[13px] font-medium ${done ? "text-muted line-through decoration-line-strong" : ""}`}>{t}</span>
                <span className="mt-0.5 block text-xs text-muted">{meta}</span>
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-3 text-xs text-muted">Share with your team · Add to calendar, Notion, Trello or Asana</p>
      </div>
    </div>
  );
}
