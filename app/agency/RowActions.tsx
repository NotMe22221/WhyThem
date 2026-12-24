"use client";
import { useState } from "react";

export type RowLinks = {
  owner: string;
  client?: string;
  plan?: string;
  pdf?: string;
  emailClient?: string;
  outreachEmail?: string;
  linkedInDm?: string;
};

const btn = "inline-flex min-h-9 items-center rounded-lg border border-line bg-white px-3 text-xs font-medium hover:border-foreground";

function Copy({ text, label, done = "Copied" }: { text: string; label: string; done?: string }) {
  const [state, setState] = useState<"idle" | "done" | "error">("idle");
  return (
    <button
      type="button"
      className={btn}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setState("done");
        } catch {
          setState("error");
        }
        setTimeout(() => setState("idle"), 1800);
      }}
    >
      <span aria-live="polite">{state === "done" ? done : state === "error" ? "Couldn't copy" : label}</span>
    </button>
  );
}

/** Per-report delivery actions on the agency dashboard: everything needed to hand a report to a client in two clicks. */
export function RowActions({ links, children, className = "" }: { links: RowLinks; children?: React.ReactNode; className?: string }) {
  return (
    <div className={`flex flex-wrap gap-2 ${className}`}>
      {links.client && <Copy text={links.client} label="Copy client link" done="Client link copied" />}
      {links.pdf && (
        <a className={btn} href={links.pdf} download>
          Download PDF
        </a>
      )}
      {links.plan && <Copy text={links.plan} label="Copy plan link" done="Plan link copied" />}
      {links.emailClient && (
        <a className={btn} href={links.emailClient}>
          Email to client
        </a>
      )}
      {links.outreachEmail && <Copy text={links.outreachEmail} label="Copy outreach email" done="Email copied" />}
      {links.linkedInDm && <Copy text={links.linkedInDm} label="Copy LinkedIn DM" done="DM copied" />}
      <a className={`${btn} text-muted`} href={links.owner}>
        Open as owner
      </a>
      {children}
    </div>
  );
}
