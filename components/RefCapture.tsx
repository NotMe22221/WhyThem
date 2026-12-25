"use client";
import { useEffect } from "react";

/**
 * Remembers an agency referral code (?ref=abc123) for 30 days so a later purchase is credited to the referrer, and a
 * visit from Product Hunt (?ref=producthunt or utm_source=producthunt) for 7 days, for the launch deal (components/PhDeal).
 */
export function RefCapture() {
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const ref = q.get("ref")?.toLowerCase();
    const secure = location.protocol === "https:" ? "; Secure" : "";
    if (ref === "producthunt" || q.get("utm_source")?.toLowerCase() === "producthunt") {
      document.cookie = `wt_ph=1; Max-Age=${7 * 86400}; Path=/; SameSite=Lax${secure}`;
      return; // "producthunt" is a source, not an agency's referral code
    }
    if (ref && /^[a-z0-9]{6,12}$/.test(ref)) {
      document.cookie = `wt_ref=${ref}; Max-Age=${30 * 86400}; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    }
  }, []);
  return null;
}
