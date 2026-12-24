import { samplePdf } from "../white-label";

/**
 * The white-label sample as a PDF: what an agency's client receives, branded by the fictional "Example Agency".
 * Public (the sample is public); rendered once per sample and PDF layout version, then served from the cache.
 */
export async function GET() {
  try {
    const out = await samplePdf();
    if (!out) return new Response("The sample isn't available right now.", { status: 404 });
    return new Response(new Uint8Array(out.pdf), {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `inline; filename="white-label-sample-${out.slug}.pdf"`,
        "x-robots-tag": "noindex",
        "cache-control": "public, max-age=3600",
      },
    });
  } catch (e) {
    console.error("[sample pdf]", e);
    return new Response("Couldn't build the sample PDF. Please try again in a moment.", { status: 500 });
  }
}
