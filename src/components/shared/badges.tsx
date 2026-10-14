import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { CATEGORY_META, FORMAT_META, PLATFORM_META, STATUS_META, type CalendarStatus, type ContentCategory, type ContentFormat, type Platform, type TrendLabel } from "@/lib/types";

export function PlatformIcon({ platform, className }: { platform: Platform; className?: string }) {
  const common = { className: cn("size-4", className), fill: "currentColor", viewBox: "0 0 24 24" };
  switch (platform) {
    case "instagram":
      return (
        <svg {...common}>
          <path d="M12 2.2c3.2 0 3.6 0 4.8.1 1.2.1 1.8.2 2.2.4.6.2 1 .5 1.4.9.4.4.7.8.9 1.4.2.4.4 1 .4 2.2.1 1.2.1 1.6.1 4.8s0 3.6-.1 4.8c-.1 1.2-.2 1.8-.4 2.2-.2.6-.5 1-.9 1.4-.4.4-.8.7-1.4.9-.4.2-1 .4-2.2.4-1.2.1-1.6.1-4.8.1s-3.6 0-4.8-.1c-1.2-.1-1.8-.2-2.2-.4-.6-.2-1-.5-1.4-.9-.4-.4-.7-.8-.9-1.4-.2-.4-.4-1-.4-2.2C2.2 15.6 2.2 15.2 2.2 12s0-3.6.1-4.8c.1-1.2.2-1.8.4-2.2.2-.6.5-1 .9-1.4.4-.4.8-.7 1.4-.9.4-.2 1-.4 2.2-.4C8.4 2.2 8.8 2.2 12 2.2Zm0 1.8c-3.1 0-3.5 0-4.7.1-1.1.1-1.5.2-1.9.3-.5.2-.8.4-1.1.7-.3.3-.6.7-.7 1.1-.1.4-.3.8-.3 1.9-.1 1.2-.1 1.6-.1 4.7s0 3.5.1 4.7c.1 1.1.2 1.5.3 1.9.2.5.4.8.7 1.1.3.3.7.6 1.1.7.4.1.8.3 1.9.3 1.2.1 1.6.1 4.7.1s3.5 0 4.7-.1c1.1-.1 1.5-.2 1.9-.3.5-.2.8-.4 1.1-.7.3-.3.6-.7.7-1.1.1-.4.3-.8.3-1.9.1-1.2.1-1.6.1-4.7s0-3.5-.1-4.7c-.1-1.1-.2-1.5-.3-1.9-.2-.5-.4-.8-.7-1.1-.3-.3-.7-.6-1.1-.7-.4-.1-.8-.3-1.9-.3C15.5 4 15.1 4 12 4Zm0 3.1a4.9 4.9 0 1 1 0 9.8 4.9 4.9 0 0 1 0-9.8Zm0 1.8a3.1 3.1 0 1 0 0 6.2 3.1 3.1 0 0 0 0-6.2Zm5.1-2.9a1.1 1.1 0 1 1 0 2.3 1.1 1.1 0 0 1 0-2.3Z" />
        </svg>
      );
    case "facebook":
      return (
        <svg {...common}>
          <path d="M22 12a10 10 0 1 0-11.6 9.9v-7H7.9V12h2.5V9.8c0-2.5 1.5-3.9 3.8-3.9 1.1 0 2.2.2 2.2.2v2.5h-1.3c-1.2 0-1.6.8-1.6 1.6V12h2.8l-.4 2.9h-2.3v7A10 10 0 0 0 22 12Z" />
        </svg>
      );
    case "youtube":
      return (
        <svg {...common}>
          <path d="M23.5 6.2a3 3 0 0 0-2.1-2.1C19.5 3.6 12 3.6 12 3.6s-7.5 0-9.4.5A3 3 0 0 0 .5 6.2C0 8.1 0 12 0 12s0 3.9.5 5.8a3 3 0 0 0 2.1 2.1c1.9.5 9.4.5 9.4.5s7.5 0 9.4-.5a3 3 0 0 0 2.1-2.1c.5-1.9.5-5.8.5-5.8s0-3.9-.5-5.8ZM9.6 15.6V8.4l6.2 3.6-6.2 3.6Z" />
        </svg>
      );
    case "linkedin":
      return (
        <svg {...common}>
          <path d="M20.4 2H3.6A1.6 1.6 0 0 0 2 3.6v16.8A1.6 1.6 0 0 0 3.6 22h16.8a1.6 1.6 0 0 0 1.6-1.6V3.6A1.6 1.6 0 0 0 20.4 2ZM8 19H5V9.5h3V19ZM6.5 8.2a1.7 1.7 0 1 1 0-3.5 1.7 1.7 0 0 1 0 3.5ZM19 19h-3v-4.6c0-1.1 0-2.5-1.5-2.5s-1.8 1.2-1.8 2.4V19h-3V9.5h2.9v1.3c.4-.8 1.4-1.5 2.8-1.5 3 0 3.6 2 3.6 4.6V19Z" />
        </svg>
      );
  }
}

export function PlatformBadge({ platform, className, showLabel = true }: { platform: Platform; className?: string; showLabel?: boolean }) {
  const meta = PLATFORM_META[platform];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-1.5 py-0.5 text-[11.5px] font-medium", className)}>
      <span style={{ color: meta.color }}>
        <PlatformIcon platform={platform} className="size-3.5" />
      </span>
      {showLabel && meta.label}
    </span>
  );
}

/** `label` overrides the English name, for screens that translate it. */
export function FormatBadge({ format, className, label }: { format: ContentFormat; className?: string; label?: string }) {
  return (
    <Badge variant="secondary" className={cn("rounded-sm font-medium", className)}>
      {label ?? FORMAT_META[format].label}
    </Badge>
  );
}

const CATEGORY_COLORS: Record<ContentCategory, string> = {
  educational: "bg-chart-2/15 text-chart-2",
  promotional: "bg-chart-5/15 text-chart-5",
  "behind-the-scenes": "bg-chart-3/15 text-chart-3",
  testimonial: "bg-chart-4/15 text-chart-4",
  "myth-busting": "bg-chart-1/15 text-chart-1",
  "before-after": "bg-success/15 text-success",
  faq: "bg-info/15 text-info",
  trend: "bg-primary/15 text-primary",
  community: "bg-muted text-muted-foreground",
};

export function CategoryBadge({ category, className, label }: { category: ContentCategory; className?: string; label?: string }) {
  return <span className={cn("inline-flex rounded-sm px-1.5 py-0.5 text-[11px] font-medium", CATEGORY_COLORS[category], className)}>{label ?? CATEGORY_META[category].label}</span>;
}

const TREND_COLORS: Record<TrendLabel, string> = {
  Exploding: "bg-destructive/15 text-destructive border-destructive/30",
  "Early Opportunity": "bg-success/15 text-success border-success/30",
  Growing: "bg-primary/15 text-primary border-primary/30",
  Rising: "bg-chart-2/15 text-chart-2 border-chart-2/30",
};

export function TrendLabelBadge({ label, className, text }: { label: TrendLabel; className?: string; text?: string }) {
  return <span className={cn("inline-flex items-center rounded-sm border px-1.5 py-0.5 text-[11px] font-semibold", TREND_COLORS[label], className)}>{text ?? label}</span>;
}

export function StatusBadge({ status, className }: { status: CalendarStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-sm border border-border bg-surface px-1.5 py-0.5 text-[11px] font-medium", className)}>
      <span className="size-1.5 rounded-full" style={{ background: meta.color }} />
      {meta.label}
    </span>
  );
}

export function ScorePill({ score, className }: { score: number; className?: string }) {
  const tone = score >= 80 ? "bg-success/15 text-success" : score >= 65 ? "bg-chart-1/15 text-chart-1" : score >= 50 ? "bg-warning/15 text-warning" : "bg-destructive/15 text-destructive";
  return <span className={cn("inline-flex min-w-9 items-center justify-center rounded-sm px-1.5 py-0.5 text-[11.5px] font-semibold tabular", tone, className)}>{Math.round(score)}</span>;
}
