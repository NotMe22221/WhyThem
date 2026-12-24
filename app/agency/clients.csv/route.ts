import { getAgencySession } from "@/lib/session";
import { toCsv } from "@/lib/export";
import { clientLink, loadDashboard } from "../data";
import { CLIENT_CSV_HEAD, clientCsvRow } from "../clients";

/** The agency's client list as a spreadsheet: one row per client website (signed-in agency only). */
export async function GET() {
  const agencyId = await getAgencySession();
  if (!agencyId) return new Response("Sign in to your agency dashboard first.", { status: 401, headers: { "cache-control": "private, no-store" } });
  const d = await loadDashboard(agencyId);
  const rows = await Promise.all(d.clients.map(async (c) => clientCsvRow(c, c.latestDone ? await clientLink(c.latestDone) : null)));
  const day = new Date().toISOString().slice(0, 10);
  // BOM so Excel reads the UTF-8 (brand names, the → in trends) correctly.
  return new Response(`\uFEFF${toCsv(CLIENT_CSV_HEAD, rows)}`, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="clients-${day}.csv"`,
      "cache-control": "private, no-store",
      "x-robots-tag": "noindex",
    },
  });
}
