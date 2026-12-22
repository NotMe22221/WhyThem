"use client";
import { useEffect } from "react";

/** Remembers an agency referral code (?ref=abc123) for 30 days so a later purchase is credited to the referrer. */
export function RefCapture() {
  useEffect(() => {
    const ref = new URLSearchParams(window.location.search).get("ref")?.toLowerCase();
    if (ref && /^[a-z0-9]{6,12}$/.test(ref)) {
      document.cookie = `wt_ref=${ref}; Max-Age=${30 * 86400}; Path=/; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    }
  }, []);
  return null;
}
