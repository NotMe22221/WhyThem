/** The "W?" mark, drawn with CSS so text extractors read the brand as "WhyThem", not "W?WhyThem". */
export function BrandMark({ className = "h-7 w-7 text-[13px]" }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-mark="W?"
      className={`grid shrink-0 place-items-center rounded-lg bg-foreground font-semibold text-white before:content-[attr(data-mark)] ${className}`}
    />
  );
}
