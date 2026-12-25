/** Time left until a real, stored deadline: "2d 4h" from two days, "47h 05m" under that, "12 min" in the last hour. Pure. */
export function leftText(ms: number): string | null {
  if (!(ms > 0)) return null;
  const m = Math.floor(ms / 60_000);
  const h = Math.floor(m / 60);
  if (h >= 48) return `${Math.floor(h / 24)}d ${h % 24}h`;
  if (h >= 1) return `${h}h ${String(m % 60).padStart(2, "0")}m`;
  return m >= 1 ? `${m} min` : "under a minute";
}

/** "Sun Dec 27, 3:41pm" in the reader's own time zone (or the one given). Pure. */
export function shortWhen(iso: string, timeZone?: string): string {
  const d = new Date(iso);
  const o = { timeZone } as const;
  const wd = d.toLocaleDateString("en-US", { ...o, weekday: "short" });
  const md = d.toLocaleDateString("en-US", { ...o, month: "short", day: "numeric" });
  const t = d.toLocaleTimeString("en-US", { ...o, hour: "numeric", minute: "2-digit" }).replace(/\s/g, "").toLowerCase();
  return `${wd} ${md}, ${t}`;
}
