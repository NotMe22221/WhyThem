"use client";
import { useEffect } from "react";

let said = false;

/**
 * A hello for people who open DevTools, with a small reward (a real, capped Stripe promo code). The code is passed in
 * by the server layout, so only this one code reaches the browser (lib/promos.ts is server-only).
 */
export function ConsoleHello({ code }: { code: string }) {
  useEffect(() => {
    if (said) return;
    said = true;
    console.log(
      `%cWhyThem%c\nPoking around the console? We like you.\nCode ${code} takes 10% off any report at checkout.`,
      "font: 600 20px system-ui; color: #0f766e",
      "font: 13px system-ui; color: inherit",
    );
  }, [code]);
  return null;
}
