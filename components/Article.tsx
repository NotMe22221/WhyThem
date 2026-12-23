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
    <article className="prose-page mx-auto max-w-3xl px-5 py-16">
      <nav aria-label="Breadcrumb" className="text-xs text-muted">
        <Link href="/" className="no-underline hover:underline">Home</Link> / <span>{props.eyebrow}</span>
      </nav>
      <p className="eyebrow mt-6">{props.eyebrow}</p>
      <h1>{props.title}</h1>
      <p className="not-prose mt-2 text-xs text-muted">
        Updated <time dateTime={props.updated}>{date}</time> · By the WhyThem team
      </p>
      <div className="lead">{props.lead}</div>
      {props.children}
      {props.faq && props.faq.length > 0 && (
        <>
          <h2>Questions</h2>
          {props.faq.map(([q, a]) => (
            <div key={q}>
              <h3>{q}</h3>
              <p>{a}</p>
            </div>
          ))}
        </>
      )}
      {props.cta !== "none" && (
        <div className="not-prose card mt-12 p-6">
          <p className="text-lg font-semibold">See who AI recommends instead of you.</p>
          <p className="mt-1 text-sm text-muted">Free check in about 60 seconds: 5 of your buyers&apos; questions, asked live on ChatGPT and Perplexity. No sign-up.</p>
          <div className="mt-4">
            <TeaserForm source={`a:${props.path}`.slice(0, 40)} />
          </div>
        </div>
      )}
      <h2>Sources</h2>
      <ol className="text-sm">
        {props.sources.map((s) => (
          <li key={s.url}>
            <a href={s.url} target="_blank" rel="noreferrer">
              {s.label}
            </a>
            {s.date ? `, ${s.date}` : ""}
          </li>
        ))}
      </ol>
      <p className="not-prose mt-8 text-xs text-muted">{INDEPENDENCE}</p>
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
