"use client";

/**
 * Branded post studio: topic in → pipeline progress (polling) → finished 1080×1350 post with
 * caption, hashtags and quality report → regenerate from any stage → download.
 * Talks only to /api/generations; the server runs the pipeline.
 */
import { CheckCircle2, CircleDashed, Download, History, ImageIcon, Loader2, RefreshCw, ShieldCheck, Sparkles, TrendingUp, TriangleAlert, XCircle } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { assetFileUrl } from "@/components/assets/asset-thumb";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { aiHeaders } from "@/lib/ai/browser";
import { GENERATION_STAGES, PLATFORMS, TONES, type Asset, type ContentGeneration, type GenerationStage, type Platform, type Tone } from "@/lib/types";
import { cn } from "@/lib/utils";
import { CopyButton } from "./copy-button";

const STAGE_LABELS: Record<GenerationStage, string> = {
  script: "Writing the copy",
  storyboard: "Planning the layout",
  asset_selection: "Choosing your photos",
  image_generation: "Creating the visual",
  composition: "Applying your brand",
  quality_check: "Quality check",
};

interface QcIssue {
  severity: "error" | "warning";
  check: string;
  message: string;
}
interface Script {
  headline: string;
  supportingLine: string;
  cta: string;
  caption: string;
  hashtags: string[];
  altText: string;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...aiHeaders(), ...(init?.headers ?? {}) } });
  const json = (await res.json()) as { data?: T; error?: string };
  if (!res.ok || json.data === undefined) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

const isActive = (g: ContentGeneration | null) => !!g && (g.status === "queued" || g.status === "running");

export function PostStudio({ defaultPlatform, initialTopic }: { defaultPlatform: Platform; initialTopic?: string }) {
  const [topic, setTopic] = useState(initialTopic ?? "");
  const [platform, setPlatform] = useState<Platform>(defaultPlatform);
  const [tone, setTone] = useState<Tone | "brand">("brand");
  const [notes, setNotes] = useState("");
  const [assets, setAssets] = useState<Asset[]>([]);
  const [picked, setPicked] = useState<string | null>(null);
  const [history, setHistory] = useState<ContentGeneration[]>([]);
  const [current, setCurrent] = useState<ContentGeneration | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [fromStage, setFromStage] = useState<GenerationStage>("script");
  const [feedback, setFeedback] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    api<Asset[]>("/api/assets")
      .then((list) => setAssets(list.filter((a) => a.source === "upload" && ["photo", "product", "team", "marketing"].includes(a.type))))
      .catch(() => undefined);
    api<ContentGeneration[]>("/api/generations?limit=12")
      .then((list) => {
        setHistory(list);
        setCurrent((c) => c ?? list[0] ?? null);
      })
      .catch(() => undefined);
  }, []);

  const poll = useCallback((id: string) => {
    if (timer.current) clearTimeout(timer.current);
    const tick = async () => {
      try {
        const g = await api<ContentGeneration>(`/api/generations/${id}`);
        setCurrent((c) => (c?.id === id || !c ? g : c));
        setHistory((h) => [g, ...h.filter((x) => x.id !== g.id)]);
        if (isActive(g)) timer.current = setTimeout(tick, 1500);
        else if (g.status === "completed") toast.success("Your post is ready");
        else toast.error(g.error ?? "Generation failed");
      } catch {
        timer.current = setTimeout(tick, 3000);
      }
    };
    timer.current = setTimeout(tick, 800);
  }, []);

  useEffect(() => {
    if (current && isActive(current)) poll(current.id);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id]);

  const start = async (path: string, body: unknown) => {
    setSubmitting(true);
    try {
      const g = await api<ContentGeneration>(path, { method: "POST", body: JSON.stringify(body) });
      setCurrent(g);
      setHistory((h) => [g, ...h]);
      poll(g.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not start");
    } finally {
      setSubmitting(false);
    }
  };

  const generate = () =>
    start("/api/generations", {
      topic,
      platform,
      ...(tone !== "brand" ? { tone } : {}),
      ...(notes.trim() ? { notes } : {}),
      ...(picked ? { assetIds: [picked] } : {}),
    });

  const regenerate = () => current && start(`/api/generations/${current.id}/regenerate`, { fromStage, ...(feedback.trim() ? { feedback } : {}) });

  const script = (current?.stages.script?.output ?? null) as Script | null;
  const qc = (current?.stages.quality_check?.output ?? null) as { passed: boolean; score: number; issues: QcIssue[] } | null;
  const busy = submitting || isActive(current);

  return (
    <div className="grid gap-6 lg:grid-cols-[380px_1fr]">
      <div className="space-y-4">
        <Card className="gap-4 p-5">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              generate();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="post-topic">Topic</Label>
              <Input id="post-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Why your gums bleed while brushing" required minLength={3} />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Platform</Label>
                <Select value={platform} onValueChange={(v) => setPlatform(v as Platform)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PLATFORMS.map((p) => (
                      <SelectItem key={p} value={p} className="capitalize">
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Tone</Label>
                <Select value={tone} onValueChange={(v) => setTone(v as Tone | "brand")}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="brand">Brand default</SelectItem>
                    {TONES.map((t) => (
                      <SelectItem key={t} value={t} className="capitalize">
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="post-notes">Extra direction (optional)</Label>
              <Textarea id="post-notes" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Offer, event, date… Sitare never invents offers." rows={2} />
            </div>
            {assets.length > 0 && (
              <div className="space-y-1.5">
                <Label>Use one of your photos (optional)</Label>
                <div className="grid grid-cols-4 gap-2">
                  {assets.slice(0, 8).map((a) => (
                    <button
                      key={a.id}
                      type="button"
                      onClick={() => setPicked((p) => (p === a.id ? null : a.id))}
                      className={cn("aspect-square overflow-hidden rounded-md border-2", picked === a.id ? "border-primary" : "border-transparent opacity-80 hover:opacity-100")}
                      title={a.description || a.type}
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={assetFileUrl(a.id)} alt={a.description || a.type} className="size-full object-cover" />
                    </button>
                  ))}
                </div>
                <p className="text-muted-foreground text-xs">Leave empty and Sitare picks the best fit, or generates a visual.</p>
              </div>
            )}
            <Button type="submit" className="w-full gap-2" disabled={busy || topic.trim().length < 3}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Sparkles className="size-4" />} Create branded post
            </Button>
          </form>
        </Card>

        {history.length > 0 && (
          <Card className="gap-2 p-4">
            <div className="text-muted-foreground flex items-center gap-1.5 text-xs font-medium">
              <History className="size-3.5" /> Recent posts
            </div>
            <div className="space-y-1">
              {history.slice(0, 8).map((g) => (
                <button
                  key={g.id}
                  onClick={() => setCurrent(g)}
                  className={cn("hover:bg-muted flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm", current?.id === g.id && "bg-muted")}
                >
                  <span className="truncate">{g.input.topic}</span>
                  <Badge variant="outline" className="shrink-0 text-[10px]">
                    v{g.version} · {g.status}
                  </Badge>
                </button>
              ))}
            </div>
          </Card>
        )}
      </div>

      <div className="space-y-4">
        {!current ? (
          <Card className="text-muted-foreground flex min-h-[420px] flex-col items-center justify-center gap-3 p-8 text-center">
            <ImageIcon className="size-10 opacity-40" />
            <p className="max-w-sm text-sm">Enter a topic and Sitare writes the copy, picks or creates the visual, applies your brand and checks quality before you publish.</p>
          </Card>
        ) : (
          <div className="grid gap-4 xl:grid-cols-[minmax(0,420px)_1fr]">
            <Card className="overflow-hidden p-0">
              {current.outputAssetId ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={assetFileUrl(current.outputAssetId)} alt={script?.altText ?? "Generated post"} className="aspect-[4/5] w-full object-cover" />
              ) : (
                <div className="bg-muted/40 flex aspect-[4/5] w-full flex-col items-center justify-center gap-2 p-6 text-center">
                  {current.status === "failed" ? <XCircle className="text-destructive size-8" /> : <Loader2 className="text-primary size-8 animate-spin" />}
                  <p className="text-sm">{current.status === "failed" ? current.error : current.currentStage ? `${STAGE_LABELS[current.currentStage]}…` : "Starting…"}</p>
                </div>
              )}
              {current.outputAssetId && (
                <div className="flex gap-2 p-3">
                  <Button asChild size="sm" variant="secondary" className="flex-1 gap-1.5">
                    <a href={assetFileUrl(current.outputAssetId)} download={`sitare-post-${current.id}.png`}>
                      <Download className="size-3.5" /> Download PNG
                    </a>
                  </Button>
                </div>
              )}
            </Card>

            <div className="space-y-4">
              {current.input.trend && (
                <Card className="gap-1.5 border-primary/30 p-4">
                  <div className="flex items-center gap-1.5 text-sm font-medium">
                    <TrendingUp className="text-primary size-4" /> Riding a live trend
                  </div>
                  <p className="text-sm">{current.input.trend.title}</p>
                  <p className="text-muted-foreground text-xs">{current.input.trend.angle}</p>
                  <p className="text-muted-foreground text-xs">
                    {current.input.trend.format} · found on {current.input.trend.sources.join(", ")}
                  </p>
                </Card>
              )}
              <Card className="gap-2 p-4">
                <div className="text-sm font-medium">Pipeline</div>
                {GENERATION_STAGES.map((s) => {
                  const r = current.stages[s];
                  const st = r?.status ?? "pending";
                  return (
                    <div key={s} className="flex items-center justify-between gap-2 text-sm">
                      <span className="flex items-center gap-2">
                        {st === "completed" ? (
                          <CheckCircle2 className="size-4 text-emerald-500" />
                        ) : st === "skipped" ? (
                          <CheckCircle2 className="text-muted-foreground size-4" />
                        ) : st === "running" ? (
                          <Loader2 className="text-primary size-4 animate-spin" />
                        ) : st === "failed" ? (
                          <XCircle className="text-destructive size-4" />
                        ) : (
                          <CircleDashed className="text-muted-foreground size-4" />
                        )}
                        {STAGE_LABELS[s]}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        {st === "skipped" && s === "image_generation" ? "used your photo" : r?.provider ? `${r.provider}${r.attempts > 1 ? ` · ${r.attempts} tries` : ""}` : ""}
                      </span>
                    </div>
                  );
                })}
                {current.costUsd > 0 && <div className="text-muted-foreground pt-1 text-xs">Est. cost ${current.costUsd.toFixed(4)}</div>}
              </Card>

              {qc && (
                <Card className="gap-2 p-4">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-sm font-medium">
                      <ShieldCheck className="size-4" /> Quality {qc.score}/100
                    </span>
                    <Badge variant={qc.passed ? "secondary" : "destructive"}>{qc.passed ? "Passed" : "Needs review"}</Badge>
                  </div>
                  {qc.issues.length === 0 ? (
                    <p className="text-muted-foreground text-xs">Copy length, CTA, claims, contrast and size all check out.</p>
                  ) : (
                    qc.issues.map((i, n) => (
                      <p key={n} className="flex gap-1.5 text-xs">
                        <TriangleAlert className={cn("mt-0.5 size-3.5 shrink-0", i.severity === "error" ? "text-destructive" : "text-amber-500")} /> {i.message}
                      </p>
                    ))
                  )}
                </Card>
              )}

              {script && (
                <Card className="gap-2 p-4">
                  <div className="flex items-center justify-between">
                    <span className="text-sm font-medium">Caption</span>
                    <CopyButton text={`${script.caption}\n\n${script.hashtags.map((h) => `#${h}`).join(" ")}`} />
                  </div>
                  <p className="text-sm whitespace-pre-line">{script.caption}</p>
                  <p className="text-primary text-xs">{script.hashtags.map((h) => `#${h}`).join(" ")}</p>
                </Card>
              )}

              {!isActive(current) && (
                <Card className="gap-3 p-4">
                  <div className="text-sm font-medium">Regenerate</div>
                  <div className="flex gap-2">
                    <Select value={fromStage} onValueChange={(v) => setFromStage(v as GenerationStage)}>
                      <SelectTrigger className="flex-1">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="script">New copy (everything)</SelectItem>
                        <SelectItem value="storyboard">New layout, same copy</SelectItem>
                        <SelectItem value="asset_selection">Different photo</SelectItem>
                        <SelectItem value="image_generation">New AI visual</SelectItem>
                        <SelectItem value="composition">Re-render branding</SelectItem>
                      </SelectContent>
                    </Select>
                    <Button onClick={regenerate} disabled={busy} variant="outline" className="gap-1.5">
                      <RefreshCw className="size-3.5" /> Go
                    </Button>
                  </div>
                  <Input value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="What should change? (optional)" />
                </Card>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
