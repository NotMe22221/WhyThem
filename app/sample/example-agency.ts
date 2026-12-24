import type { ViewReport } from "@/lib/view";

/**
 * The white-label sample: the public sample report as an agency's client would see it, branded by a clearly fictional
 * agency ("Example Agency": neutral slate colour, initials logo, placeholder booking link). Never a real agency's name.
 */
export const EXAMPLE_AGENCY = {
  agencyName: "Example Agency",
  primaryColor: "#475569",
  initials: "EA",
} as const;

/** Initials logo as an inline SVG (web report: no request, nothing to host). */
export const EXAMPLE_LOGO_SVG = `data:image/svg+xml,${encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48"><rect width="48" height="48" rx="11" fill="${EXAMPLE_AGENCY.primaryColor}"/><text x="24" y="31" text-anchor="middle" font-family="Helvetica,Arial,sans-serif" font-size="19" font-weight="700" fill="#fff">${EXAMPLE_AGENCY.initials}</text></svg>`,
)}`;

/** The demo white label: on the web the booking link stays on the page ("#"); the PDF shows a reserved example address. */
export function exampleWhiteLabel(target: "web" | "pdf"): NonNullable<ViewReport["whiteLabel"]> {
  return {
    agencyName: EXAMPLE_AGENCY.agencyName,
    primaryColor: EXAMPLE_AGENCY.primaryColor,
    logoUrl: target === "web" ? EXAMPLE_LOGO_SVG : undefined,
    bookingUrl: target === "web" ? "#" : "https://example.com/book-a-call",
    showPoweredBy: false,
  };
}

/** The sample report wearing the demo white label. Pure. */
export function withExampleLabel(r: ViewReport, target: "web" | "pdf" = "web"): ViewReport {
  return { ...r, whiteLabel: exampleWhiteLabel(target) };
}
