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

describe("white-label first paint (app/layout.tsx)", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("../app/layout.tsx", import.meta.url), "utf8");
  // The constants are template literals in the layout (a layout may only export Next's own fields): evaluate them as written.
  const constant = (name: string) => {
    const m = src.match(new RegExp(`const ${name} = (\`[^\`]*\`);`));
    if (!m) throw new Error(`${name} not found in app/layout.tsx`);
    return new Function(`return ${m[1]}`)() as string;
  };
  const script = constant("PRIVATE_SHELL_SCRIPT");
  const css = constant("PRIVATE_SHELL_CSS");
  const marks = (pathname: string) => {
    const attrs: Record<string, string> = {};
    const document = { documentElement: { setAttribute: (k: string, v: string) => (attrs[k] = v) } };
    new Function("location", "document", script)({ pathname }, document);
    return "data-priv" in attrs;
  };

  it("marks report, quick-check and plan links (owner or client) before paint", () => {
    for (const p of ["/r/abc", "/r/abc/answers", "/t/abc", "/p/abc", "/p/abc/tasks.csv"]) expect(marks(p), p).toBe(true);
  });
  it("leaves every other page alone", () => {
    for (const p of ["/", "/agencies", "/agency", "/reports", "/pricing", "/privacy", "/terms", "/t", "/sample", "/guides/x"]) expect(marks(p), p).toBe(false);
  });
  it("hides the chrome only while <main> is still streaming, and keeps its space", () => {
    expect(css).toBe('html[data-priv] body:has(main template[id^="B:"]) .site-chrome{visibility:hidden}');
    expect(src).toContain("<script dangerouslySetInnerHTML={{ __html: PRIVATE_SHELL_SCRIPT }} />");
    expect(src).toContain("<style dangerouslySetInnerHTML={{ __html: PRIVATE_SHELL_CSS }} />");
  });
});

describe("white-label sample (/sample?view=agency and its PDF)", async () => {
  const { EXAMPLE_AGENCY, exampleWhiteLabel, withExampleLabel } = await import("@/app/sample/example-agency");
  it("uses a clearly fictional agency, a neutral colour and no WhyThem branding", () => {
    expect(EXAMPLE_AGENCY.agencyName).toBe("Example Agency");
    const web = exampleWhiteLabel("web");
    expect(web).toMatchObject({ agencyName: "Example Agency", bookingUrl: "#", showPoweredBy: false });
    expect(web.logoUrl).toMatch(/^data:image\/svg\+xml,/);
    expect(decodeURIComponent(web.logoUrl!)).toContain(">EA<");
    expect(JSON.stringify(exampleWhiteLabel("pdf"))).not.toMatch(/whythem/i);
    expect(exampleWhiteLabel("pdf").bookingUrl).toBe("https://example.com/book-a-call");
  });
  it("only swaps the white label", () => {
    const r = { id: "x", kind: "pro", whiteLabel: null } as unknown as Parameters<typeof withExampleLabel>[0];
    const out = withExampleLabel(r);
    expect(out).toMatchObject({ id: "x", kind: "pro", whiteLabel: { agencyName: "Example Agency" } });
    expect(r.whiteLabel).toBeNull();
  });
});
