"use client";

/**
 * Live trends: scrape → rank → match runs on the server (/api/trends/scan); this panel starts a
 * scan, polls it, shows source health and the trends matched to this business, and turns a
 * match into a branded post (/api/trends/generate → Generator → Branded post).
 */
import { AlertTriangle, ExternalLink, ImageIcon, Loader2, MapPin, Radar, RefreshCw, ShieldAlert, Sparkles } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { SectionCard } from "@/components/shared/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { aiHeaders } from "@/lib/ai/browser";
import type { TrendScanContent, TrendMatch, RankedTrend, SourceReport } from "@/lib/trend-intel/types";
import type { TrendScan } from "@/lib/types";
import { cn } from "@/lib/utils";

const SOURCE_SHORT: Record<string, string> = {
  "google-trends": "Google Trends",
  "google-news": "News",
  "google-suggest": "Google search",
  reddit: "Reddit",
  x: "X",
  "youtube-shorts": "YT Shorts",
  instagram: "Instagram",
  linkedin: "LinkedIn",
  memes: "Memes",
  "local-conditions": "Weather/AQI",
  calendar: "Festivals",
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...aiHeaders(), ...(init?.headers ?? {}) } });
  const json = (await res.json()) as { data?: T; error?: string };
  if (!res.ok || json.data === undefined) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

/** Fire-and-forget: feedback must never get in the way of the user. */
function sendFeedback(scanId: string, events: { trendId: string; event: "shown" | "dismissed" | "accepted"; position?: number }[]) {
  if (!events.length) return;
  void fetch("/api/trends/feedback", { method: "POST", headers: { "content-type": "application/json", ...aiHeaders() }, body: JSON.stringify({ scanId, events }), keepalive: true }).catch(() => undefined);
}

function SourceChip({ r }: { r: SourceReport }) {
  return (
    <span
      title={r.error ?? r.note ?? `${r.count} signals via ${r.via ?? "?"} in ${(r.latencyMs / 1000).toFixed(1)} s${r.cached ? " (cached)" : ""}`}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md border px-2 py-1 text-[11px] font-medium",
        r.status === "ok" ? "border-success/30 bg-success/10 text-success" : r.status === "empty" || r.status === "skipped" ? "border-border text-muted-foreground" : "border-destructive/30 bg-destructive/10 text-destructive",
      )}
    >
      {SOURCE_SHORT[r.source] ?? r.label}
      <span className="tabular opacity-80">{r.status === "error" ? "!" : r.status === "skipped" ? "off" : r.count}</span>
    </span>
  );
}

function MatchCard({ m, onCreate, onDismiss, creating }: { m: TrendMatch; onCreate: () => void; onDismiss: () => void; creating: boolean }) {
  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge variant="secondary" className="capitalize">
              {m.format}
            </Badge>
            {m.sources.map((s) => (
              <Badge key={s} variant="outline" className="text-[10px]">
                {SOURCE_SHORT[s] ?? s}
              </Badge>
            ))}
            {m.risk !== "low" && (
              <Badge variant="outline" className="text-[10px] text-amber-600">
                {m.risk} risk
              </Badge>
            )}
          </div>
          <p className="text-[15px] font-semibold leading-snug">{m.hook}</p>
          <p className="text-muted-foreground text-xs">
            Trend: {m.url ? (
              <a href={m.url} target="_blank" rel="noreferrer noopener" className="hover:text-foreground inline-flex items-center gap-0.5 underline-offset-2 hover:underline">
                {m.title.slice(0, 90)} <ExternalLink className="size-3" />
              </a>
            ) : (
              m.title.slice(0, 90)
            )}
          </p>
        </div>
        <div className="shrink-0 text-right">
          <div className="text-xl font-semibold tabular leading-none">{m.fitScore}</div>
          <div className="text-muted-foreground text-[10px]">fit</div>
        </div>
      </div>
      <p className="text-sm">{m.angle}</p>
      <p className="text-muted-foreground flex gap-1.5 text-xs">
        <MapPin className="mt-0.5 size-3.5 shrink-0" /> {m.localConnection}
      </p>
      {m.formatNotes && <p className="text-muted-foreground text-xs">Format: {m.formatNotes}</p>}
      <div className="flex items-end justify-between gap-3">
        <p className="text-primary min-w-0 text-xs">{m.hashtags.slice(0, 8).map((h) => `#${h}`).join(" ")}</p>
        {m.imageUrl && (
          <a href={m.url ?? m.imageUrl} target="_blank" rel="noreferrer noopener" title={`Reference only${m.imageCredit ? ` — © ${m.imageCredit}` : ""}`} className="shrink-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={m.imageUrl} alt="" referrerPolicy="no-referrer" className="size-12 rounded-md border object-cover" />
          </a>
        )}
      </div>
      <div className="flex items-center gap-2">
        <Button onClick={onCreate} disabled={creating} size="sm" className="flex-1 gap-1.5">
          {creating ? <Loader2 className="size-3.5 animate-spin" /> : <ImageIcon className="size-3.5" />} Create post from this trend
        </Button>
        <Button onClick={onDismiss} disabled={creating} size="sm" variant="ghost" title="Hide this suggestion">
          Not for me
        </Button>
      </div>
    </div>
  );
}

function TrendRow({ t }: { t: RankedTrend }) {
  return (
    <div className="flex items-center gap-3 border-b border-border/60 py-2 text-sm last:border-0">
      <span className="w-8 shrink-0 text-right font-semibold tabular">{t.score}</span>
      <span className="min-w-0 flex-1 truncate" title={t.summary ?? t.title}>
        {t.url ? (
          <a href={t.url} target="_blank" rel="noreferrer noopener" className="hover:underline">
            {t.title}
          </a>
        ) : (
          t.title
        )}
      </span>
      {!t.safety.safe && (
        <span className="text-destructive flex shrink-0 items-center gap-1 text-[11px]">
          <ShieldAlert className="size-3" /> {t.safety.reason}
        </span>
      )}
      <span className="text-muted-foreground hidden shrink-0 text-[11px] sm:inline">{t.locality.level}</span>
      <span className="text-muted-foreground hidden w-40 shrink-0 truncate text-right text-[11px] md:inline">{t.sources.map((s) => SOURCE_SHORT[s] ?? s).join(" · ")}</span>
    </div>
  );
}

export function LiveTrendsPanel() {
  const router = useRouter();
  const [scan, setScan] = useState<TrendScan | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [starting, setStarting] = useState(false);
  const [creating, setCreating] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [showUnsafe, setShowUnsafe] = useState(false);
  const [dismissed, setDismissed] = useState<Set<string>>(new Set());
  const shownFor = useRef<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const poll = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    const tick = async () => {
      try {
        const s = await api<TrendScan | null>("/api/trends/scan");
        setScan(s);
        if (s?.status === "running") timer.current = setTimeout(tick, 2500);
        else if (s?.status === "failed") toast.error(s.error ?? "Trend scan failed");
      } catch {
        timer.current = setTimeout(tick, 5000);
      }
    };
    timer.current = setTimeout(tick, 1500);
  }, []);

  useEffect(() => {
    api<TrendScan | null>("/api/trends/scan")
      .then((s) => {
        setScan(s);
        if (s?.status === "running") poll();
      })
      .catch(() => undefined)
      .finally(() => setLoaded(true));
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [poll]);

  const start = async (force: boolean) => {
    setStarting(true);
    try {
      const s = await api<TrendScan>("/api/trends/scan", { method: "POST", body: JSON.stringify({ force }) });
      setScan(s);
      if (s.status === "running") poll();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start the scan");
    } finally {
      setStarting(false);
    }
  };

  const createPost = async (m: TrendMatch) => {
    if (!scan) return;
    setCreating(m.trendId);
    sendFeedback(scan.id, [{ trendId: m.trendId, event: "accepted", position: content?.matches.findIndex((x) => x.trendId === m.trendId) }]);
    try {
      const job = await api<{ id: string }>("/api/trends/generate", { method: "POST", body: JSON.stringify({ scanId: scan.id, trendId: m.trendId }) });
      toast.success("Creating your post…");
      router.push(`/generator?post=${encodeURIComponent(job.id)}`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start the post");
      setCreating(null);
    }
  };

  const content = scan?.status === "ready" ? (scan.content as TrendScanContent) : null;

  // "shown" once per scan, with each suggestion's position in the list.
  useEffect(() => {
    if (!scan || !content || shownFor.current === scan.id) return;
    shownFor.current = scan.id;
    sendFeedback(scan.id, content.matches.map((m, position) => ({ trendId: m.trendId, event: "shown" as const, position })));
  }, [scan, content]);

  const dismiss = (m: TrendMatch) => {
    if (!scan) return;
    setDismissed((d) => new Set(d).add(m.trendId));
    sendFeedback(scan.id, [{ trendId: m.trendId, event: "dismissed", position: content?.matches.findIndex((x) => x.trendId === m.trendId) }]);
  };

  const running = scan?.status === "running" || starting;
  const listed = content ? content.trends.filter((t) => showUnsafe || t.safety.safe).slice(0, showAll ? 60 : 15) : [];
  const unsafeCount = content?.trends.filter((t) => !t.safety.safe).length ?? 0;

  return (
    <SectionCard
      title="Live trends for your business"
      description={
        content
          ? `${content.location.city}${content.location.region ? `, ${content.location.region}` : ""} · ${content.totalSignals} signals from ${content.reports.filter((r) => r.status === "ok").length}/${content.reports.length} sources · ${new Date(scan!.updatedAt).toLocaleString()}`
          : "Scrapes Google Trends, local news and searches, X, YouTube Shorts, Instagram hashtags, Reddit, memes, LinkedIn and local weather/air — then picks what fits you."
      }
      actions={
        <Button onClick={() => start(Boolean(content))} disabled={running || !loaded} size="sm" className="gap-1.5" variant={content ? "outline" : "default"}>
          {running ? <Loader2 className="size-3.5 animate-spin" /> : content ? <RefreshCw className="size-3.5" /> : <Radar className="size-3.5" />}
          {running ? "Scanning…" : content ? "Refresh" : "Scan live trends"}
        </Button>
      }
    >
      {running && !content && (
        <div className="text-muted-foreground flex items-center gap-2 py-6 text-sm">
          <Loader2 className="size-4 animate-spin" /> Reading 10 sources and matching trends to your business — about 30 seconds.
        </div>
      )}
      {scan?.status === "failed" && (
        <p className="text-destructive flex items-center gap-1.5 text-sm">
          <AlertTriangle className="size-4" /> {scan.error}
        </p>
      )}
      {content && (
        <div className="space-y-5">
          <div className="flex flex-wrap gap-1.5">
            {content.reports.map((r) => (
              <SourceChip key={r.source} r={r} />
            ))}
          </div>
          <p className="flex items-start gap-2 text-sm">
            <Sparkles className="text-primary mt-0.5 size-4 shrink-0" />
            <span>
              {content.summary}
              {content.mock && <span className="text-muted-foreground"> (matched by Sitare&apos;s playbook — add an AI key in Settings for model-written angles)</span>}
            </span>
          </p>
          {content.matches.length > 0 && (
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {content.matches
                .filter((m) => !dismissed.has(m.trendId))
                .map((m) => (
                  <MatchCard key={m.trendId} m={m} creating={creating === m.trendId} onCreate={() => createPost(m)} onDismiss={() => dismiss(m)} />
                ))}
            </div>
          )}
          <div>
            <div className="mb-1 flex items-center justify-between">
              <span className="text-sm font-medium">What is trending around you</span>
              <span className="flex gap-3 text-xs">
                {unsafeCount > 0 && (
                  <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setShowUnsafe((v) => !v)}>
                    {showUnsafe ? "Hide" : "Show"} {unsafeCount} filtered (sensitive)
                  </button>
                )}
                <button type="button" className="text-muted-foreground hover:text-foreground" onClick={() => setShowAll((v) => !v)}>
                  {showAll ? "Show fewer" : "Show all"}
                </button>
              </span>
            </div>
            {listed.map((t) => (
              <TrendRow key={t.id} t={t} />
            ))}
          </div>
        </div>
      )}
    </SectionCard>
  );
}
