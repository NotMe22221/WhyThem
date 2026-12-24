"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import { CloseIcon, LockIcon, MenuIcon } from "@/components/ui/icons";
import { applyAppChrome } from "@/components/ui/app-chrome";

const LINKS = [
  { href: "/pricing", label: "Pricing" },
  { href: "/agencies", label: "Agencies" },
  { href: "/methodology", label: "Methodology" },
  { href: "/sample", label: "Sample report" },
] as const;

const isCurrent = (current: string | null, href: string) => current === href || (!!current && current.startsWith(`${href}/`));

/**
 * Header navigation. `current` is the pathname (null while it is unknown, e.g. in the prerendered shell).
 *
 * On app pages (report, plan, checkout, referral, report links) phones get compact chrome: the layout's head script
 * sets html[data-app] before first paint, and globals.css (".app-chrome") then hides the menu and swaps the one action:
 * "Free check" for visitors, nothing for owners, "Secure checkout by Stripe" on checkout. Without JavaScript the full
 * header shows.
 */
export function NavBar({ current }: { current: string | null }) {
  const menu = useRef<HTMLDetailsElement>(null);

  // Compact app chrome follows client-side navigations too (e.g. home → checkout → back to home).
  useEffect(() => {
    if (current !== null) applyAppChrome(current, window.location.search);
  }, [current]);

  // The mobile menu is a native <details>, so it opens before (and without) JavaScript. Once hydrated, it also closes
  // on Escape, on a tap outside and on a link click, and focus goes back to the toggle.
  useEffect(() => {
    // Read the ref on each event: the <details> is re-keyed (a new element) on every navigation.
    const close = (refocus: boolean) => {
      const d = menu.current;
      if (!d?.open) return;
      d.open = false;
      if (refocus) d.querySelector("summary")?.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && menu.current?.open) {
        e.preventDefault();
        close(true);
      }
    };
    const onDown = (e: PointerEvent) => {
      const d = menu.current;
      if (!d?.open || d.contains(e.target as Node)) return;
      // Don't steal focus from a field or link the visitor tapped outside the menu. Otherwise refocus the toggle after
      // the browser's own click focus has run (it would move focus to <main>, which is focusable for the skip link).
      const t = e.target as HTMLElement | null;
      const interactive = !!t?.closest('a,button,input,select,textarea,summary,label,[tabindex]:not([tabindex="-1"])');
      close(false);
      if (interactive) return;
      // Touch fires its compatibility mouse events (and their focus change) after pointerup, so wait for the click.
      const refocusToggle = () => {
        clearTimeout(expire);
        setTimeout(() => menu.current?.querySelector("summary")?.focus(), 0);
      };
      const expire = setTimeout(() => document.removeEventListener("click", refocusToggle, true), 1000);
      document.addEventListener("click", refocusToggle, { capture: true, once: true });
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onDown);
    };
  }, []);

  // A menu link closes the menu and puts focus back on the toggle, also after the navigation re-keys the <details>.
  const refocus = useRef(false);
  const closeMenu = () => {
    const d = menu.current;
    if (!d?.open) return;
    d.open = false;
    d.querySelector("summary")?.focus();
    refocus.current = true;
  };
  useEffect(() => {
    if (!refocus.current) return;
    refocus.current = false;
    menu.current?.querySelector("summary")?.focus();
  }, [current]);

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
      <span className="nav-secure hidden items-center gap-1.5 text-[13px] text-muted">
        <LockIcon size={13} />
        Secure checkout by Stripe
      </span>
      <Link href="/#check" className="nav-cta btn-accent btn-sm ml-1 sm:ml-2">
        Free check
      </Link>
      {/* Re-keyed on navigation so it closes. */}
      <details key={current ?? "shell"} ref={menu} className="nav-menu group md:hidden">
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
                    onClick={closeMenu}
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
