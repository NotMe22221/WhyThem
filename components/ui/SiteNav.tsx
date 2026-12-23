"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { CloseIcon, MenuIcon } from "@/components/ui/icons";

const LINKS = [
  { href: "/pricing", label: "Pricing" },
  { href: "/agencies", label: "Agencies" },
  { href: "/methodology", label: "Methodology" },
  { href: "/sample", label: "Sample report" },
] as const;

const isCurrent = (current: string | null, href: string) => current === href || (!!current && current.startsWith(`${href}/`));

/** Header navigation. `current` is the pathname (null while it is unknown, e.g. in the prerendered shell). */
export function NavBar({ current }: { current: string | null }) {
  return (
    <nav aria-label="Main" className="flex items-center gap-1 sm:gap-2">
      <ul className="hidden items-center gap-1 md:flex">
        {LINKS.map((l) => {
          const on = isCurrent(current, l.href);
          return (
            <li key={l.href}>
              <Link
                href={l.href}
                aria-current={on ? "page" : undefined}
                className={`inline-flex min-h-11 items-center rounded-md px-3 text-sm transition-colors hover:text-foreground ${on ? "font-medium text-foreground" : "text-muted"}`}
              >
                {l.label}
              </Link>
            </li>
          );
        })}
      </ul>
      <Link href="/#check" className="btn-accent btn-sm ml-1 sm:ml-2">
        Free check
      </Link>
      {/* Mobile menu: a native disclosure, so it works before (and without) JavaScript. Re-keyed on navigation so it closes. */}
      <details key={current ?? "shell"} className="group md:hidden">
        <summary
          aria-label="Menu"
          className="grid h-11 w-11 cursor-pointer list-none place-items-center rounded-md text-foreground hover:bg-stone-100 [&::-webkit-details-marker]:hidden"
        >
          <span className="group-open:hidden">
            <MenuIcon size={20} />
          </span>
          <span className="hidden group-open:block">
            <CloseIcon size={20} />
          </span>
        </summary>
        <div className="absolute inset-x-0 top-full border-b border-line bg-background shadow-[0_8px_24px_-12px_rgba(20,22,26,0.18)]">
          <ul className="mx-auto max-w-6xl px-3 py-2">
            {LINKS.map((l) => {
              const on = isCurrent(current, l.href);
              return (
                <li key={l.href}>
                  <Link
                    href={l.href}
                    aria-current={on ? "page" : undefined}
                    className={`flex min-h-12 items-center rounded-md px-3 text-[15px] hover:bg-stone-100 ${on ? "font-semibold text-foreground" : "text-foreground"}`}
                  >
                    {l.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      </details>
    </nav>
  );
}

/** Header nav with aria-current set from the URL. Wrap in <Suspense fallback={<NavBar current={null} />}>. */
export function SiteNav() {
  return <NavBar current={usePathname()} />;
}
