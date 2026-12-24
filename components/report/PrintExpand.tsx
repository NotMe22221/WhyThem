"use client";

import { useEffect } from "react";

/**
 * Ctrl/Cmd+P fallback for reports (the real PDF is the Download PDF button):
 * - opens every collapsed section (60/90-day fixes, etc.) while printing, then restores them;
 * - lets table cards break across pages (a whole-card `break-inside: avoid` pushed the question table
 *   to the next page and left a near-blank page), with the header row repeated on each page.
 */
export function PrintExpand() {
  useEffect(() => {
    let opened: HTMLDetailsElement[] = [];
    const before = () => {
      opened = [...document.querySelectorAll<HTMLDetailsElement>("main details:not([open])")].filter((d) => !d.closest(".no-print"));
      for (const d of opened) d.open = true;
    };
    const after = () => {
      for (const d of opened) d.open = false;
      opened = [];
    };
    window.addEventListener("beforeprint", before);
    window.addEventListener("afterprint", after);
    return () => {
      window.removeEventListener("beforeprint", before);
      window.removeEventListener("afterprint", after);
    };
  }, []);
  return <style media="print">{`.card:has(table){break-inside:auto}thead{display:table-header-group}`}</style>;
}
