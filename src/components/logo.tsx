import { cn } from "@/lib/utils";

/** An italic ƒ in a rounded square — a formula, which is what this tool is for. */
export function Logo({ className }: { className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-6 shrink-0 place-items-center rounded-md bg-foreground font-serif text-background italic",
        className,
      )}
    >
      <span className="translate-y-[-0.03em] text-[0.7em] leading-none">ƒ</span>
    </span>
  );
}
