"use client";
import { useState } from "react";
import { Spinner } from "@/components/app/checkout-parts";

/**
 * In-app browsers (LinkedIn, Instagram, Facebook, Gmail, Google app, Line, Android WebViews) pass the feature checks but
 * silently drop blob downloads, so there the button stays a plain link: navigating to the PDF opens it, as it always did.
 */
const IN_APP = /FBAN|FBAV|FB_IAB|Instagram|LinkedInApp|GSA\/|Line\/|; wv\)|GoogleApp|Snapchat|Twitter|Pinterest/i;
export const isInAppBrowser = (ua: string) => IN_APP.test(ua);

/**
 * Downloads the real PDF (built on the server). Building one takes a few seconds, so the button shows
 * "Preparing PDF…" until the file arrives, then saves it. In-app browsers and browsers without blob downloads get a
 * plain navigation instead, which opens or downloads the file; a network failure also falls back to it.
 */
export function PrintButton({ href }: { href?: string }) {
  const [state, setState] = useState<"idle" | "busy" | "error">("idle");
  const [msg, setMsg] = useState("");
  if (!href) return null;
  return (
    <span className="inline-flex flex-col items-start">
      <a
        className="btn-ghost"
        href={href}
        download
        aria-disabled={state === "busy" || undefined}
        onClick={async (ev) => {
          if (
            typeof window === "undefined" ||
            !("download" in HTMLAnchorElement.prototype) ||
            typeof URL.createObjectURL !== "function" ||
            isInAppBrowser(navigator.userAgent)
          )
            return;
          ev.preventDefault();
          if (state === "busy") return;
          setState("busy");
          setMsg("");
          try {
            const res = await fetch(href);
            if (!res.ok) {
              setMsg((await res.text().catch(() => "")).slice(0, 200) || "Couldn't build the PDF. Please try again.");
              setState("error");
              return;
            }
            const blob = await res.blob();
            const name = /filename="([^"]+)"/.exec(res.headers.get("content-disposition") ?? "")?.[1] ?? "ai-visibility-report.pdf";
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 30_000);
            setState("idle");
          } catch {
            setState("idle");
            window.location.href = href;
          }
        }}
      >
        {state === "busy" ? (
          <>
            <Spinner className="mr-1.5 h-4 w-4" /> Preparing PDF…
          </>
        ) : (
          "Download PDF"
        )}
      </a>
      <span aria-live="polite" className="mt-1 max-w-xs text-xs text-red-700">
        {state === "error" ? msg : ""}
      </span>
    </span>
  );
}
