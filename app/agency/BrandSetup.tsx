"use client";
import { useId, useState } from "react";
import { brandReady, isHttpUrl } from "./labels";

export type BrandValues = {
  agencyName: string;
  logoUrl: string;
  primaryColor: string;
  bookingUrl: string;
  contactEmail: string;
  showPoweredBy: boolean;
};

const HEX = /^#[0-9a-f]{6}$/i;

/**
 * The agency's white-label branding with a live preview of the report cover.
 * mode "setup": the first-run card above the run form; its button confirms the branding (needs a name, and a logo or
 * a booking link) and unlocks reports. mode "settings": the same fields in the settings panel, saved any time.
 */
export function BrandSetup({ initial, action, mode }: { initial: BrandValues; action: (fd: FormData) => Promise<void>; mode: "setup" | "settings" }) {
  const id = useId();
  const [v, setV] = useState(initial);
  const [logoOk, setLogoOk] = useState<boolean | null>(null);
  const set = (k: keyof BrandValues) => (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = k === "showPoweredBy" ? e.target.checked : e.target.value;
    if (k === "logoUrl") setLogoOk(null);
    setV((x) => ({ ...x, [k]: val }));
  };
  const color = HEX.test(v.primaryColor) ? v.primaryColor : "#111827";
  const ready = brandReady(v);
  const logo = isHttpUrl(v.logoUrl) ? v.logoUrl.trim() : null;
  const name = v.agencyName.trim() || "Your agency";

  return (
    <form action={action} className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,420px)]">
      <div className="grid min-w-0 gap-4 sm:grid-cols-2">
        <label className="text-sm sm:col-span-2">
          <span className="font-medium">Agency name</span>
          <input name="agencyName" className="input mt-1" value={v.agencyName} onChange={set("agencyName")} maxLength={80} required autoComplete="organization" />
          <span className="mt-1 block text-xs text-muted">Shown as &ldquo;Prepared by {name}&rdquo; on every page, PDF and link preview.</span>
        </label>
        <label className="text-sm sm:col-span-2">
          <span className="font-medium">Logo URL</span>
          <input
            name="logoUrl"
            type="url"
            inputMode="url"
            className="input mt-1"
            placeholder="https://youragency.com/logo.png"
            value={v.logoUrl}
            onChange={set("logoUrl")}
            maxLength={500}
            aria-describedby={`${id}-logo`}
          />
          <span id={`${id}-logo`} className="mt-1 block text-xs text-muted">
            {logo && logoOk === false
              ? "We couldn't load an image from that address. Use a direct link to a PNG, SVG or JPG."
              : "A direct link to a PNG, SVG or JPG. Wide logos work best; it's shown about 32 px tall."}
          </span>
        </label>
        <div className="text-sm">
          <label htmlFor={`${id}-color`} className="font-medium">
            Brand colour
          </label>
          <div className="mt-1 flex items-center gap-2">
            <input
              id={`${id}-picker`}
              type="color"
              aria-label="Pick brand colour"
              className="h-11 w-12 shrink-0 cursor-pointer rounded-lg border border-line bg-white p-1"
              value={color}
              onChange={set("primaryColor")}
            />
            <input id={`${id}-color`} name="primaryColor" className="input" value={v.primaryColor} onChange={set("primaryColor")} maxLength={7} pattern="#[0-9a-fA-F]{6}" />
          </div>
        </div>
        <label className="text-sm">
          <span className="font-medium">Booking link</span>
          <input
            name="bookingUrl"
            type="url"
            inputMode="url"
            className="input mt-1"
            placeholder="https://cal.com/you"
            value={v.bookingUrl}
            onChange={set("bookingUrl")}
            maxLength={500}
          />
        </label>
        <label className="text-sm sm:col-span-2">
          <span className="font-medium">Contact email (shown on reports and PDFs)</span>
          <input name="contactEmail" type="email" className="input mt-1" value={v.contactEmail} onChange={set("contactEmail")} maxLength={200} />
        </label>
        <label className="flex items-center gap-2 text-sm sm:col-span-2">
          <input type="checkbox" name="showPoweredBy" checked={v.showPoweredBy} onChange={set("showPoweredBy")} /> Show &ldquo;Powered by WhyThem&rdquo; on reports
        </label>
        <div className="flex flex-col gap-2 sm:col-span-2 sm:flex-row sm:items-center">
          <button className="btn-primary w-full shrink-0 whitespace-nowrap sm:w-fit" disabled={mode === "setup" && !ready}>
            {mode === "setup" ? "Confirm branding" : "Save"}
          </button>
          <p className="text-xs text-muted" role={mode === "setup" && !ready ? "status" : undefined}>
            {mode === "setup"
              ? ready
                ? "Looks good. You can change it later; changes apply to reports you run after that."
                : "Add your agency name and a logo or a booking link to continue."
              : "Changes apply to reports you run after saving."}
          </p>
        </div>
      </div>

      {/* Live preview of the report cover, at the sizes the report uses */}
      <div className="min-w-0">
        <p className="text-xs font-medium tracking-wide text-muted uppercase">Preview: what your client sees</p>
        <div className="mt-2 overflow-hidden rounded-xl border border-line bg-white shadow-sm" aria-hidden>
          <div className="h-1.5" style={{ background: color }} />
          <div className="p-5">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-line bg-white text-sm font-semibold text-muted">C</div>
              <p className="min-w-0 truncate text-sm text-muted">Prepared by {name}</p>
              {logo && logoOk !== false && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={logo} alt="" className="ml-auto h-8 max-w-[140px] object-contain" onLoad={() => setLogoOk(true)} onError={() => setLogoOk(false)} />
              )}
            </div>
            <p className="mt-4 text-2xl font-semibold tracking-tight">Client Co</p>
            <p className="mt-1 text-xs text-muted">client.com · AI visibility report</p>
            <div className="mt-4 grid gap-2 text-xs">
              {[
                ["Client Co", 38, true],
                ["Competitor", 72, false],
              ].map(([n, w, me]) => (
                <div key={String(n)} className="grid grid-cols-[84px_1fr] items-center gap-2">
                  <span className={me ? "font-medium" : "text-muted"}>{n}</span>
                  <span className="h-2 rounded-full bg-stone-100">
                    <span className="block h-2 rounded-full" style={{ width: `${w}%`, background: me ? color : "#a8a29e" }} />
                  </span>
                </div>
              ))}
            </div>
            <div className="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line p-3 text-sm">
              {isHttpUrl(v.bookingUrl) ? (
                <>
                  <span className="font-medium">Questions about this report? Talk to {name}.</span>
                  <span className="btn-primary pointer-events-none !min-h-0 px-3 py-1.5 text-xs">Book a call</span>
                </>
              ) : (
                <span className="text-muted">No booking link: the web report ends without a way to book a call with you.</span>
              )}
            </div>
            {v.showPoweredBy && <p className="mt-3 text-[11px] text-muted">Powered by WhyThem</p>}
          </div>
        </div>
      </div>
    </form>
  );
}
