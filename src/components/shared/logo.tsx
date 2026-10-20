import { cn } from "@/lib/utils";

/** NexoraLabsAI mark: a video frame with a play button, on a rounded tile, since the product makes videos and posts. */
export function Logo({ className }: { className?: string }) {
  return (
    <span className={cn("relative inline-flex shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground", className)} aria-hidden>
      <svg viewBox="0 0 24 24" fill="none" className="size-[66%]">
        <rect x="2.75" y="5" width="18.5" height="14" rx="3.5" stroke="currentColor" strokeWidth="2" />
        <path d="M10 9.2v5.6c0 .5.55.8.97.53l4.3-2.8a.63.63 0 0 0 0-1.06l-4.3-2.8A.63.63 0 0 0 10 9.2Z" fill="currentColor" />
        <circle cx="18.6" cy="3.4" r="1.4" fill="currentColor" opacity={0.75} />
      </svg>
    </span>
  );
}
