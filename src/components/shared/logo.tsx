import { cn } from "@/lib/utils";

/** Sitare ("star" in Hindi/Urdu) mark — a four-point star on a rounded tile. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("relative inline-flex shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground", className)} aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" className="size-[62%]">
        <path d="M12 2.5c.6 4.6 3.4 7.4 8 8-4.6.6-7.4 3.4-8 8-.6-4.6-3.4-7.4-8-8 4.6-.6 7.4-3.4 8-8Z" fill="currentColor" />
        <circle cx="19" cy="5" r="1.4" fill="currentColor" opacity={0.75} />
      </svg>
    </span>
  );
}
