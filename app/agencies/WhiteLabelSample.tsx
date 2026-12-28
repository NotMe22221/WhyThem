import { ScoreDial } from "@/components/report/parts";
import { getSampleView } from "@/app/sample/sample-data";
import { EXAMPLE_AGENCY } from "@/app/sample/example-agency";
import { engineCountLabel } from "@/lib/report-numbers";

const WEB = "/sample?view=agency";
const PDF = "/sample/white-label.pdf";

/**
 * "See a white-label sample": the public sample report as an agency's client sees it (web and PDF), with a cover
 * thumbnail drawn from the same sample. Branded by a fictional agency, never a real one.
 */
export async function WhiteLabelSample() {
  const r = await getSampleView();
  if (!r) return null;
  const m = r.metrics;
  const when = new Date(r.completedAt ?? r.createdAt).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  return (
    <section id="white-label-sample" className="mt-24 scroll-mt-24" aria-labelledby="wls-h">
      <div className="grid gap-10 lg:grid-cols-12 lg:items-center">
        <div className="lg:col-span-6">
          <h2 id="wls-h" className="text-2xl font-semibold tracking-tight sm:text-3xl">
            See a white-label sample
          </h2>
          <p className="mt-3 max-w-[60ch] leading-relaxed text-muted">
            Judge the output before you buy: our full sample report, exactly as your client would get it, branded by a made-up agency. Its logo, colours and booking link
            are where yours go, on every page and in the PDF. Nothing from WhyThem appears in the report itself; the link is hosted on whythem.dev.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row">
            <a href={WEB} rel="nofollow" className="btn-primary">
              Open the white-label report
            </a>
            <a href={PDF} rel="nofollow" className="btn-ghost">
              Download the white-label PDF
            </a>
          </div>
          <p className="mt-3 text-xs text-muted">
            &ldquo;{EXAMPLE_AGENCY.agencyName}&rdquo; is fictional. {r.demo ? "The sample's answers are demo data." : "The data is a real Pro Report."}
          </p>
        </div>
        <a
          href={WEB}
          rel="nofollow"
          aria-label="Open the white-label sample report"
          className="group block min-w-0 lg:col-span-6"
        >
          <figure className="overflow-hidden rounded-2xl border border-line bg-white shadow-[0_1px_2px_rgba(20,22,26,0.04),0_12px_40px_-12px_rgba(20,22,26,0.16)] transition group-hover:-translate-y-0.5 motion-reduce:transition-none">
            <div className="h-1.5" style={{ background: EXAMPLE_AGENCY.primaryColor }} />
            <div className="p-6 sm:p-8">
              <div className="flex items-center justify-between gap-3">
                <p className="text-[11px] font-semibold tracking-[0.14em] text-muted uppercase">Prepared by {EXAMPLE_AGENCY.agencyName}</p>
                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-sm font-bold text-white" style={{ background: EXAMPLE_AGENCY.primaryColor }}>
                  {EXAMPLE_AGENCY.initials}
                </span>
              </div>
              <p className="mt-5 text-3xl font-semibold tracking-tight break-words sm:text-4xl">{m.site.brandName}</p>
              <p className="mt-2 text-sm text-muted">
                {r.domain} · {when}
              </p>
              <div className="mt-6 flex items-center gap-5 border-t border-line pt-6">
                <div className="w-28 shrink-0 text-center">
                  <ScoreDial score={r.score} grade={m.grade} size={96} />
                </div>
                <p className="min-w-0 text-[15px] leading-snug text-ink-soft">
                  {engineCountLabel(m.usableEngines)} · {m.overall.promptsTotal} buyer questions · {m.overall.answersTotal} AI answers, with the outreach list, fix kit and
                  a 30/60/90-day plan.
                </p>
              </div>
            </div>
            <figcaption className="border-t border-line bg-surface-muted/60 px-6 py-3 text-xs text-muted">Cover of the white-label sample · click to open it</figcaption>
          </figure>
        </a>
      </div>
    </section>
  );
}
