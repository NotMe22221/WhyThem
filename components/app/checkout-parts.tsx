import { IconCheck } from "./icons";

const INTENT_LABELS: Record<string, string> = {
  recommendation: "Recommendation",
  comparison: "Comparison",
  pricing: "Pricing",
  problem: "Problem",
  branded: "About you",
};

export function intentLabel(intent: string) {
  return INTENT_LABELS[intent] ?? intent.charAt(0).toUpperCase() + intent.slice(1);
}

/** Small neutral tag for a buyer question's type. */
export function IntentTag({ intent, count }: { intent: string; count?: number }) {
  return (
    <span className="badge">
      {intentLabel(intent)}
      {count !== undefined && <span className="tabular-nums text-muted">{count}</span>}
    </span>
  );
}

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={`animate-spin motion-reduce:animate-none ${className}`} aria-hidden fill="none">
      <circle cx="8" cy="8" r="6" stroke="currentColor" strokeOpacity="0.25" strokeWidth="2" />
      <path d="M14 8a6 6 0 00-6-6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

const STEPS = ["Your website", "Review and pay"];

/** Two-step checkout progress. */
export function Stepper({ step }: { step: 1 | 2 }) {
  return (
    <ol className="flex items-center gap-3 text-sm" aria-label={`Checkout, step ${step} of 2`}>
      {STEPS.map((label, i) => {
        const n = i + 1;
        const state = n < step ? "done" : n === step ? "current" : "todo";
        return (
          <li key={label} className="flex items-center gap-3" aria-current={state === "current" ? "step" : undefined}>
            {i > 0 && <span aria-hidden className="h-px w-6 bg-line sm:w-10" />}
            <span className="flex items-center gap-2">
              <span
                aria-hidden
                className={`grid h-6 w-6 place-items-center rounded-full text-xs font-semibold tabular-nums ${
                  state === "done" ? "bg-accent text-white" : state === "current" ? "bg-foreground text-white" : "border border-line bg-white text-muted"
                }`}
              >
                {state === "done" ? <IconCheck className="h-3.5 w-3.5" /> : n}
              </span>
              <span className={state === "current" ? "font-medium text-foreground" : "text-muted"}>
                {label}
                {state === "done" && <span className="sr-only"> (done)</span>}
              </span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
