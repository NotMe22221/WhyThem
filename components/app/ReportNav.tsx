"use client";
import { useEffect, useRef, useState } from "react";

/**
 * Sticky section nav for long reports: horizontally scrollable on phones (edge fade shows there's more),
 * highlights the section in view (aria-current) and keeps that link scrolled into view.
 */
export function ReportNav({ items, chromeless = false }: { items: [string, string][]; chromeless?: boolean }) {
  const [active, setActive] = useState<string | null>(null);
  const [edges, setEdges] = useState({ left: false, right: false });
  const listRef = useRef<HTMLUListElement>(null);

  // Which section is in view: the last one whose top has passed the nav.
  useEffect(() => {
    const els = items.map(([id]) => document.getElementById(id)).filter((e): e is HTMLElement => !!e);
    if (!els.length) return;
    const onScroll = () => {
      const line = 160;
      let cur: string | null = null;
      for (const el of els) if (el.getBoundingClientRect().top - line <= 0) cur = el.id;
      // At the very bottom, the last section is current even if it's short.
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4) cur = els[els.length - 1].id;
      setActive(cur);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, [items]);

  // Edge fades only where there is more to scroll.
  useEffect(() => {
    const ul = listRef.current;
    if (!ul) return;
    const update = () => setEdges({ left: ul.scrollLeft > 4, right: ul.scrollLeft + ul.clientWidth < ul.scrollWidth - 4 });
    update();
    ul.addEventListener("scroll", update, { passive: true });
    window.addEventListener("resize", update);
    return () => {
      ul.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);

  // Keep the current link visible inside the horizontal strip (without moving the page).
  useEffect(() => {
    const ul = listRef.current;
    const a = active ? ul?.querySelector<HTMLElement>(`a[href="#${active}"]`) : null;
    if (!ul || !a) return;
    const left = a.offsetLeft - ul.offsetLeft;
    if (left < ul.scrollLeft + 16 || left + a.offsetWidth > ul.scrollLeft + ul.clientWidth - 16) {
      ul.scrollTo({ left: Math.max(0, left - 24), behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    }
  }, [active]);

  const mask =
    edges.left && edges.right
      ? "linear-gradient(to right, transparent, black 32px, black calc(100% - 48px), transparent)"
      : edges.right
        ? "linear-gradient(to right, black calc(100% - 48px), transparent)"
        : edges.left
          ? "linear-gradient(to right, transparent, black 32px)"
          : undefined;

  return (
    <nav aria-label="Report sections" className={`no-print sticky z-20 border-b border-line bg-white/95 backdrop-blur ${chromeless ? "top-0" : "top-[var(--header-h,61px)]"}`}>
      <ul
        ref={listRef}
        className="mx-auto flex max-w-6xl gap-1 overflow-x-auto px-3 [scrollbar-width:none] sm:px-4 [&::-webkit-scrollbar]:hidden"
        style={mask ? { maskImage: mask, WebkitMaskImage: mask } : undefined}
      >
        {items.map(([id, label]) => {
          const on = active === id;
          return (
            <li key={id} className="shrink-0">
              <a
                href={`#${id}`}
                aria-current={on ? "location" : undefined}
                className={`relative inline-flex min-h-11 items-center whitespace-nowrap px-2.5 text-sm transition-colors ${
                  on ? "font-medium text-foreground" : "text-muted hover:text-foreground"
                }`}
              >
                {label}
                <span aria-hidden className={`absolute inset-x-2.5 bottom-0 h-0.5 rounded-full ${on ? "bg-foreground" : "bg-transparent"}`} />
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
