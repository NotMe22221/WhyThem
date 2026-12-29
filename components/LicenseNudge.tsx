import Link from "next/link";
import { getSlots } from "@/lib/slots";
import { licenseQuote } from "@/lib/license-pricing";
import { dollars } from "@/lib/ladder";

/**
 * "Checking more than one site?" pointer to the 5-report Pro license, with live ladder prices. Every number is the real
 * checkout price: licenseQuote is what the license checkout charges.
 */
export async function LicenseNudge({ className = "", lead = "Checking more than one website?" }: { className?: string; lead?: string }) {
  const s = await getSlots();
  const q = licenseQuote("lic_pro5", { snapshot: s.snapshot.priceCents, pro: s.pro.priceCents });
  return (
    <p className={className}>
      <span className="font-medium text-foreground">{lead}</span> One payment, {q.reports} Pro reports for {dollars(q.priceCents)} ({dollars(q.perReportCents)} each
      {q.savingCents > 0 ? `, ${dollars(q.savingCents)} less than buying them one by one` : ""}). Reports never expire and work on any website.{" "}
      <Link href="/pricing#licenses" className="btn-link">
        See licenses
      </Link>
    </p>
  );
}
