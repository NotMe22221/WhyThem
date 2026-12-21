import type { ViewReport } from "@/lib/view";

export type PlanTask = {
  id: string;
  group: string; // "First 30 days" | "Content plan · Week 2" …
  title: string;
  detail: string;
  due: Date;
  meta: string; // "High impact · Small effort" or "LinkedIn"
};

const DAY = 864e5;

/** Turn a report's fixes and content plan into dated tasks. Dates start from when the report was delivered. */
export function buildPlan(r: ViewReport): PlanTask[] {
  const start = new Date(r.completedAt ?? r.createdAt);
  start.setHours(9, 0, 0, 0);
  const tasks: PlanTask[] = [];
  for (const phase of [30, 60, 90] as const) {
    const list = r.fixes.filter((f) => f.phase === phase);
    const from = phase === 30 ? 2 : phase === 60 ? 31 : 61;
    const span = 26;
    list.forEach((f, i) => {
      tasks.push({
        id: `fix:${f.id}`,
        group: `First ${phase} days`,
        title: f.title,
        detail: `${f.why}\n\n${f.how}`,
        due: new Date(start.getTime() + (from + Math.round((span * i) / Math.max(1, list.length))) * DAY),
        meta: `${f.impact} impact · ${f.effort} effort`,
      });
    });
  }
  (r.fixkit?.contentPlan ?? []).forEach((c, i) => {
    tasks.push({
      id: `post:${i}`,
      group: `Content plan · Week ${c.week}`,
      title: `${c.channel}: ${c.title}`,
      detail: `${c.angle}${c.question ? `\n\nTargets the buyer question: "${c.question}"` : ""}`,
      due: new Date(start.getTime() + ((c.week - 1) * 7 + 1 + (i % 3) * 2) * DAY),
      meta: c.channel,
    });
  });
  return tasks;
}

/** iCalendar file: one all-day event per task (works with Google Calendar, Outlook, Apple Calendar). */
export function toIcs(tasks: PlanTask[], name: string, url: string) {
  const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const d = (x: Date) => x.toISOString().slice(0, 10).replace(/-/g, "");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const fold = (line: string) => line.match(/.{1,73}/g)!.join("\r\n ");
  const events = tasks.map((t) => {
    const end = new Date(t.due.getTime() + DAY);
    return [
      "BEGIN:VEVENT",
      `UID:${t.id.replace(/[^a-z0-9:-]/gi, "")}-${d(t.due)}@whythem`,
      `DTSTAMP:${stamp}`,
      `DTSTART;VALUE=DATE:${d(t.due)}`,
      `DTEND;VALUE=DATE:${d(end)}`,
      fold(`SUMMARY:${esc(`[AI visibility] ${t.title}`)}`),
      fold(`DESCRIPTION:${esc(`${t.meta}\n\n${t.detail}\n\nPlan: ${url}`)}`),
      "END:VEVENT",
    ].join("\r\n");
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//WhyThem//Action plan//EN", "CALSCALE:GREGORIAN", fold(`X-WR-CALNAME:${esc(`${name} AI visibility plan`)}`), ...events, "END:VCALENDAR", ""].join("\r\n");
}

/** CSV with the columns Notion, Trello (via CSV import) and Asana recognise. */
export function toCsv(tasks: PlanTask[], state: Record<string, boolean>) {
  const q = (s: string) => `"${s.replace(/"/g, '""')}"`;
  const rows = tasks.map((t) => [q(t.title), q(t.group), t.due.toISOString().slice(0, 10), q(t.meta), q(t.detail), state[t.id] ? "Done" : "To do"].join(","));
  return ["Name,Section,Due Date,Tags,Description,Status", ...rows].join("\r\n");
}
