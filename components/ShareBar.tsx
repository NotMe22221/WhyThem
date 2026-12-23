"use client";
import { useState, useSyncExternalStore } from "react";
import { IconCheck, IconLink, IconShare } from "@/components/app/icons";

const btn =
  "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-white px-3 text-sm font-medium text-foreground transition-colors hover:border-[#8f8a82] hover:bg-stone-50 sm:min-h-9";

/** Share a link via WhatsApp, LinkedIn, X, email, the phone's share sheet, or copy. */
export function ShareBar({ url, text, title = "Share", className = "" }: { url: string; text: string; title?: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const canNative = useSyncExternalStore(
    () => () => {},
    () => "share" in navigator,
    () => false,
  );
  const e = encodeURIComponent;
  const links = [
    { name: "WhatsApp", href: `https://wa.me/?text=${e(`${text} ${url}`)}` },
    { name: "LinkedIn", href: `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}` },
    { name: "X", href: `https://x.com/intent/post?text=${e(text)}&url=${e(url)}` },
    { name: "Email", href: `mailto:?subject=${e(title)}&body=${e(`${text}\n\n${url}`)}` },
  ];
  return (
    <div className={`no-print flex flex-wrap items-center gap-2 ${className}`}>
      {canNative && (
        <button type="button" className={btn} onClick={() => navigator.share({ title, text, url }).catch(() => {})}>
          <IconShare className="h-4 w-4 text-muted" />
          Share…
        </button>
      )}
      {links.map((l) => (
        <a key={l.name} href={l.href} target="_blank" rel="noopener noreferrer" className={btn}>
          {l.name}
          {l.name !== "Email" && <span className="sr-only"> (opens in a new tab)</span>}
        </a>
      ))}
      <button
        type="button"
        className={btn}
        onClick={async () => {
          await navigator.clipboard.writeText(url).catch(() => {});
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        }}
      >
        {copied ? <IconCheck className="h-4 w-4 text-accent" /> : <IconLink className="h-4 w-4 text-muted" />}
        <span aria-live="polite">{copied ? "Link copied" : "Copy link"}</span>
      </button>
    </div>
  );
}
