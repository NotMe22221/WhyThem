"use client";
import { useState } from "react";

/** Filters the client list by website or brand, in the browser (rows carry data-client="<domain> <brand>"). */
export function ClientSearch({ total, listId }: { total: number; listId: string }) {
  const [shown, setShown] = useState(total);
  return (
    <div className="order-last flex min-w-0 basis-full items-center gap-3 sm:order-none sm:basis-auto sm:flex-1">
      <label className="min-w-0 flex-1 text-sm">
        <span className="sr-only">Search clients by website or name</span>
        <input
          type="search"
          className="input"
          placeholder="Search clients"
          autoCapitalize="none"
          spellCheck={false}
          onChange={(e) => {
            const q = e.target.value.trim().toLowerCase();
            let n = 0;
            document.querySelectorAll<HTMLElement>(`#${listId} > [data-client]`).forEach((el) => {
              const hit = !q || (el.dataset.client ?? "").includes(q);
              el.hidden = !hit;
              if (hit) n++;
            });
            setShown(n);
          }}
        />
      </label>
      <span className="shrink-0 text-xs text-muted tabular-nums" aria-live="polite">
        {shown === total ? `${total} client${total === 1 ? "" : "s"}` : `${shown} of ${total}`}
      </span>
    </div>
  );
}
