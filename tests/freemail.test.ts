import { describe, expect, it } from "vitest";
import { isFreeMailDomain } from "@/lib/freemail";

describe("free-mail domains", () => {
  it("refuses consumer mail providers and their subdomains", () => {
    for (const d of ["gmail.com", "GMAIL.COM", "outlook.com", "proton.me", "icloud.com", "yahoo.co.uk", "eu.gmail.com"]) expect(isFreeMailDomain(d)).toBe(true);
  });
  it("allows agency domains, including ones that merely contain a provider's name", () => {
    for (const d of ["acme-agency.com", "gmailmarketing.io", "notgmail.com", "studio.co.uk"]) expect(isFreeMailDomain(d)).toBe(false);
  });
});
