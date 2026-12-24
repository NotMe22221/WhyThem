"use client";
import { useState } from "react";

/** The invite link with Copy, Email and LinkedIn buttons. */
export function InviteShare({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  const subject = "20% off an AI search visibility report";
  const body = `I used WhyThem to see what ChatGPT, Gemini and other AI assistants say when buyers ask about our category, and which competitors they recommend instead. You get 20% off your first report with my link:\n\n${url}`;
  const mailto = `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  const linkedin = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;
  return (
    <div>
      <label htmlFor="invite-url" className="field-label">
        Your invite link
      </label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <input id="invite-url" className="input min-w-0 flex-1 font-mono text-sm" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
        <button
          type="button"
          className="btn-primary shrink-0"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(url);
            } catch {
              (document.getElementById("invite-url") as HTMLInputElement | null)?.select();
              document.execCommand?.("copy");
            }
            setCopied(true);
            setTimeout(() => setCopied(false), 2500);
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
      <p aria-live="polite" className="sr-only">
        {copied ? "Invite link copied" : ""}
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        <a href={mailto} className="btn-ghost">
          Email it
        </a>
        <a href={linkedin} target="_blank" rel="noopener noreferrer" className="btn-ghost">
          Share on LinkedIn
        </a>
      </div>
    </div>
  );
}
