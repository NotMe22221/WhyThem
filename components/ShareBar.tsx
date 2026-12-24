"use client";
import { useState, useSyncExternalStore } from "react";
import { IconCheck, IconLink, IconShare } from "@/components/app/icons";

const btn =
  "inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-line-strong bg-white px-3 text-sm font-medium text-foreground transition-colors hover:border-[#8f8a82] hover:bg-stone-50 sm:min-h-9";

export type ShareChannel = "native" | "whatsapp" | "linkedin" | "x" | "email" | "copy";
const ALL: ShareChannel[] = ["native", "whatsapp", "linkedin", "x", "email", "copy"];

/**
 * Share a link via WhatsApp, LinkedIn, X, email, the phone's share sheet, or copy. `channels` limits the buttons
 * (white-label reports offer Copy link and Email only); the default is all of them.
 */
export function ShareBar({
  url,
  text,
  title = "Share",
  className = "",
  channels = ALL,
}: {
  url: string;
  text: string;
  title?: string;
  className?: string;
  channels?: ShareChannel[];
}) {
  // "copied": the clipboard accepted it. "manual": it didn't (some in-app browsers), so show the link to select by hand.
  const [copy, setCopy] = useState<"idle" | "copied" | "manual">("idle");
  const canNative = useSyncExternalStore(
    () => () => {},
    () => "share" in navigator,
    () => false,
  );
  const e = encodeURIComponent;
  const on = new Set(channels);
  const links = [
    {
      id: "whatsapp",
      name: "WhatsApp",
      href: `https://wa.me/?text=${e(`${text} ${url}`)}`,
    },
    {
      id: "linkedin",
      name: "LinkedIn",
      href: `https://www.linkedin.com/sharing/share-offsite/?url=${e(url)}`,
    },
    {
      id: "x",
      name: "X",
      href: `https://x.com/intent/post?text=${e(text)}&url=${e(url)}`,
    },
    {
      id: "email",
      name: "Email",
      href: `mailto:?subject=${e(title)}&body=${e(`${text}\n\n${url}`)}`,
    },
  ].filter((l) => on.has(l.id as ShareChannel));
  return (
    <div className={`no-print flex flex-wrap items-center gap-2 ${className}`}>
      {canNative && on.has("native") && (
        <button type="button" className={btn} onClick={() => navigator.share({ title, text, url }).catch(() => {})}>
          <IconShare className="h-4 w-4 text-muted" />
          Share…
        </button>
      )}
      {links.map((l) => (
        <a key={l.name} href={l.href} target={l.id === "email" ? undefined : "_blank"} rel="noopener noreferrer" className={btn}>
          {l.name}
          {l.id !== "email" && <span className="sr-only"> (opens in a new tab)</span>}
        </a>
      ))}
      {on.has("copy") && (
        <button
          type="button"
          className={btn}
          onClick={async () => {
            try {
              if (!navigator.clipboard?.writeText) throw new Error("no clipboard");
              await navigator.clipboard.writeText(url);
              setCopy("copied");
              setTimeout(() => setCopy((c) => (c === "copied" ? "idle" : c)), 1500);
            } catch {
              setCopy("manual");
            }
          }}
        >
          {copy === "copied" ? <IconCheck className="h-4 w-4 text-accent" /> : <IconLink className="h-4 w-4 text-muted" />}
          <span aria-live="polite">{copy === "copied" ? "Link copied" : "Copy link"}</span>
        </button>
      )}
      {copy === "manual" && (
        <label className="block w-full text-xs text-muted">
          Copying isn&apos;t allowed here. Select the link and copy it:
          <input
            readOnly
            value={url}
            autoFocus
            onFocus={(ev) => ev.currentTarget.select()}
            className="mt-1 block w-full min-w-0 rounded-md border border-line bg-white px-2 py-2 font-mono text-xs text-foreground"
          />
        </label>
      )}
    </div>
  );
}
