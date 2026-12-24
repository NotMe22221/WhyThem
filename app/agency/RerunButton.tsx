"use client";

/**
 * "Re-run (1 Pro credit)": spends a credit, so it asks first. Without JavaScript the form still posts (no prompt).
 * The server action re-checks everything (newest run, 7+ days, credits) before spending.
 */
export function RerunButton({ id, credit, left, action }: { id: string; credit: "snapshot" | "pro"; left: number; action: (fd: FormData) => Promise<void> }) {
  const label = credit === "pro" ? "Pro" : "Snapshot";
  const none = left <= 0;
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(`Re-run this report for 1 ${label} credit? Same questions and competitors, asked again on every engine, then compared with this run. You have ${left} left.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <button
        className="inline-flex min-h-9 items-center rounded-lg border border-line bg-white px-3 text-xs font-medium hover:border-foreground disabled:cursor-not-allowed disabled:opacity-60"
        disabled={none}
        title={none ? `No ${label} credits left` : undefined}
      >
        Re-run (1 {label} credit)
      </button>
    </form>
  );
}
