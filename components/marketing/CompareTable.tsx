import Link from "next/link";
import { Price } from "@/components/SlotPrice";
import { CheckIcon, MinusIcon } from "@/components/ui/icons";

type Cell = string | boolean;
const ROWS: [string, Cell, Cell][] = [
  ["Buyer questions", "30", "50"],
  ["AI engines", "5", "5, plus live web-search answers on your top 10 questions"],
  ["How often each question is asked", "ChatGPT and Gemini twice, the others once", "ChatGPT, Gemini and Perplexity 3 times; Claude and AI Overviews once"],
  ["Competitor share of voice, per engine", true, true],
  ["Map of the pages AI cites", true, true],
  ["Technical checks", true, true],
  ["30/60/90-day plan and shareable action plan", true, true],
  ["Every raw AI answer behind the numbers", true, true],
  ["Outreach list: the pages to get onto, with drafted pitches", false, true],
  ["Fact-check of what AI says about you", false, true],
  ["Fix kit: FAQ, comparison page, pitch emails", false, true],
  ["Re-run with before/after comparison (day 7 to 60)", "+$39", "Included"],
  ["7-day money-back guarantee", true, true],
];

function Value({ v }: { v: Cell }) {
  if (v === true)
    return (
      <span className="inline-flex text-accent">
        <CheckIcon size={18} />
        <span className="sr-only">Included</span>
      </span>
    );
  if (v === false)
    return (
      <span className="inline-flex text-stone-400">
        <MinusIcon size={18} />
        <span className="sr-only">Not included</span>
      </span>
    );
  return <span>{v}</span>;
}

/** Snapshot vs Pro Report, feature by feature. */
export function CompareTable() {
  return (
    <div className="relative overflow-x-auto rounded-xl border border-line bg-white" role="region" aria-label="Snapshot and Pro Report compared" tabIndex={0}>
      <table className="w-full min-w-[560px] border-collapse text-left text-[15px]">
        <caption className="sr-only">What the Snapshot and the Pro Report include</caption>
        <thead>
          <tr className="border-b border-line-strong align-bottom">
            <th scope="col" className="w-[44%] px-5 py-4 text-sm font-medium text-muted">
              Feature
            </th>
            <th scope="col" className="w-[28%] px-4 py-4">
              <span className="block font-semibold">Snapshot</span>
              <span className="text-sm font-normal text-muted tabular-nums">
                <Price tier="snapshot" /> one-time
              </span>
            </th>
            <th scope="col" className="w-[28%] bg-stone-50 px-4 py-4">
              <span className="flex items-center gap-2 font-semibold">
                Pro Report <span className="badge-solid">Recommended</span>
              </span>
              <span className="text-sm font-normal text-muted tabular-nums">
                <Price tier="pro" /> one-time
              </span>
            </th>
          </tr>
        </thead>
        <tbody>
          {ROWS.map(([f, a, b]) => (
            <tr key={f} className="border-b border-line last:border-b-0">
              <th scope="row" className="px-5 py-3.5 align-top font-normal">
                {f}
              </th>
              <td className="px-4 py-3.5 align-top text-ink-soft">
                <Value v={a} />
              </td>
              <td className="bg-stone-50 px-4 py-3.5 align-top text-ink-soft">
                <Value v={b} />
              </td>
            </tr>
          ))}
          <tr className="border-t border-line">
            <td className="px-5 py-4" />
            <td className="px-4 py-4">
              <Link href="/checkout?tier=snapshot" className="btn-ghost btn-sm w-full">
                Get the Snapshot
              </Link>
            </td>
            <td className="bg-stone-50 px-4 py-4">
              <Link href="/checkout?tier=pro" className="btn-primary btn-sm w-full">
                Get the Pro Report
              </Link>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
