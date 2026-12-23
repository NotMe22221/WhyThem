"use client";
import { useEffect } from "react";
import { promo } from "@/lib/promos";

let said = false;

/** A hello for people who open DevTools, with a small reward (a real, capped Stripe promo code). */
export function ConsoleHello() {
  useEffect(() => {
    if (said) return;
    said = true;
    console.log(
      `%cWhyThem%c\nPoking around the console? We like you.\nCode ${promo("FOUNDTHEM10").code} takes 10% off any report at checkout.`,
      "font: 600 20px system-ui; color: #0f766e",
      "font: 13px system-ui; color: inherit",
    );
  }, []);
  return null;
}
