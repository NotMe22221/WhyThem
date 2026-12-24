import { describe, expect, it } from "vitest";
import { WL_ICON, whiteLabelMeta } from "@/components/report/meta";

const noWhyThem = (x: unknown) => expect(JSON.stringify(x).toLowerCase()).not.toContain("whythem");

describe("whiteLabelMeta", () => {
  it("titles the page with the client's brand and the agency, absolute (no '· WhyThem' template)", () => {
    const m = whiteLabelMeta({ brand: "Acme Plumbing", what: "AI visibility report", wl: { agencyName: "Brightpixel SEO" }, image: "/t/x/opengraph-image" });
    expect(m.title).toEqual({ absolute: "Acme Plumbing: AI visibility report, prepared by Brightpixel SEO" });
    expect(m.openGraph).toMatchObject({ title: "Acme Plumbing: AI visibility report, prepared by Brightpixel SEO", siteName: "Brightpixel SEO" });
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "Acme Plumbing: AI visibility report, prepared by Brightpixel SEO" });
    expect(m.description).toContain("Prepared by Brightpixel SEO");
    expect(m.manifest).toBeNull();
    noWhyThem(m);
  });

  it("drops 'free' from the quick check's name on an agency link", () => {
    const m = whiteLabelMeta({ brand: "Northwind", what: "free AI visibility check", wl: { agencyName: "Bright" } });
    expect(m.title).toEqual({ absolute: "Northwind: AI visibility check, prepared by Bright" });
  });

  it("uses the agency logo as the icon, or a neutral icon (never the WhyThem favicon)", () => {
    const withLogo = whiteLabelMeta({ brand: "A", what: "AI visibility report", wl: { agencyName: "B", logoUrl: "https://b.example/logo.png" } });
    expect(withLogo.icons).toEqual({ icon: [{ url: "https://b.example/logo.png" }], shortcut: [{ url: "https://b.example/logo.png" }], apple: [{ url: "https://b.example/logo.png" }] });
    const none = whiteLabelMeta({ brand: "A", what: "AI visibility report", wl: { agencyName: "B", logoUrl: "javascript:alert(1)" } });
    expect(none.icons).toMatchObject({ icon: [{ url: WL_ICON }] });
  });

  it("works without an agency name and without an image", () => {
    const m = whiteLabelMeta({ brand: "A", what: "AI visibility report", wl: {} });
    expect(m.title).toEqual({ absolute: "A: AI visibility report" });
    expect(m.openGraph).not.toHaveProperty("siteName");
    expect(m.twitter).toMatchObject({ card: "summary", images: [] });
    noWhyThem(m);
  });
});
