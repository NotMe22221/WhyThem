import Link from "next/link";
import { TeaserForm } from "@/components/TeaserForm";
import { JsonLd } from "@/components/JsonLd";
import { INDEPENDENCE, ORG_ID, abs, breadcrumbLd, faqLd } from "@/lib/seo";

export type Source = { label: string; url: string; date?: string };

/**
 * Answer-first article layout for guides and research pages.
 * - `lead` is the direct answer in 2–3 sentences (what AI assistants and featured snippets quote).
 * - Every statistic in the body must also appear in `sources` with a working URL and a date.
 */
export function Article(props: {
  path: string;
  eyebrow: string;
  title: string;
  description: string;
  lead: React.ReactNode;
  updated: string; // ISO date, e.g. "2026-12-23"
  published?: string;
  sources: Source[];
  faq?: [string, string][];
  children: React.ReactNode;
  cta?: "check" | "none";
}) {
  const date = new Date(`${props.updated}T12:00:00Z`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
  return (
    <article className="prose-page mx-auto max-w-3xl px-5 pt-10 pb-20 sm:pt-14">
      <nav aria-label="Breadcrumb" className="not-prose text-sm text-muted">
        <ol className="flex flex-wrap items-center gap-1.5">
          <li>
            <Link href="/" className="hover:text-foreground hover:underline">
              Home
            </Link>
          </li>
          <li aria-hidden className="text-line-strong">
            /
          </li>
          <li aria-current="page" className="text-foreground">
            {props.eyebrow}
          </li>
        </ol>
      </nav>
      <h1 className="!mt-8">{props.title}</h1>
      <p className="not-prose mt-4 flex flex-wrap items-center gap-x-2 text-sm text-muted">
        <span>
          Updated <time dateTime={props.updated}>{date}</time>
        </span>
        <span aria-hidden>·</span>
        <span>By the WhyThem team</span>
      </p>
      <div className="lead border-b border-line pb-8">{props.lead}</div>
      {props.children}
      {props.faq && props.faq.length > 0 && (
        <>
          <h2>Questions</h2>
          <div className="not-prose mt-6 divide-y divide-line border-y border-line">
            {props.faq.map(([q, a]) => (
              <div key={q} className="py-5">
                <h3 className="text-[17px] font-semibold text-foreground">{q}</h3>
                <p className="mt-2 max-w-[68ch] text-base leading-relaxed text-ink-soft">{a}</p>
              </div>
            ))}
          </div>
        </>
      )}
      {props.cta !== "none" && (
        <aside className="not-prose mt-14 rounded-2xl border border-line bg-white p-5 shadow-[0_1px_2px_rgba(20,22,26,0.04)] sm:p-7">
          <p className="text-xl font-semibold tracking-tight">See who AI recommends instead of you.</p>
          <p className="mt-1.5 text-[15px] text-muted">Free check in about 60 seconds: 5 of your buyers&apos; questions, asked live on ChatGPT and Perplexity. No sign-up.</p>
          <div className="mt-5">
            <TeaserForm source={`a:${props.path}`.slice(0, 40)} />
          </div>
        </aside>
      )}
      <h2>Sources</h2>
      <ol className="!text-[15px]">
        {props.sources.map((s) => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noreferrer">
              {s.label}
            </a>
            {s.date ? <span className="text-muted">, {s.date}</span> : null}
          </li>
        ))}
      </ol>
      <p className="not-prose mt-10 border-t border-line pt-6 text-xs leading-relaxed text-muted">{INDEPENDENCE}</p>
      <JsonLd
        data={[
          {
            "@type": "Article",
            "@id": `${abs(props.path)}#article`,
            headline: props.title,
            description: props.description,
            url: abs(props.path),
            mainEntityOfPage: abs(props.path),
            datePublished: props.published ?? props.updated,
            dateModified: props.updated,
            author: { "@id": ORG_ID },
            publisher: { "@id": ORG_ID },
            inLanguage: "en",
            citation: props.sources.map((s) => s.url),
          },
          breadcrumbLd([["Home", "/"], [props.eyebrow, props.path]]),
          ...(props.faq && props.faq.length ? [faqLd(props.faq)] : []),
        ]}
      />
    </article>
  );
}
