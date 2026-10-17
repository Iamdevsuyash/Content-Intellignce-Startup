"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, CircleAlert, Clock, ExternalLink, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useLocale, useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n";
import { PLATFORM_META, type Platform, type Publication } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Platforms a post can go to from here; the server only accepts the ones the business uses. */
const PUBLISHABLE: Platform[] = ["instagram", "facebook", "youtube"];

interface ListResponse {
  data?: Publication[];
  meta?: { publishing?: { enabled: boolean; provider: string | null } };
  error?: string;
}

const STATUS_KEY: Record<Publication["status"], MessageKey> = {
  queued: "post.publish.status.queued",
  running: "post.publish.status.running",
  scheduled: "post.publish.status.scheduled",
  published: "post.publish.status.published",
  failed: "post.publish.status.failed",
};

/**
 * Send a finished post or video to the business's own account, now or at a chosen time. It shows
 * nothing at all when publishing isn't set up on this server: Download and Share are right there.
 */
export function PublishPanel({ generationId, platforms }: { generationId: string; platforms: Platform[] }) {
  const t = useT();
  const locale = useLocale();
  const choices = PUBLISHABLE.filter((p) => platforms.includes(p));
  const [list, setList] = useState<Publication[]>([]);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [picked, setPicked] = useState<Platform | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const [when, setWhen] = useState("");
  const [busy, setBusy] = useState(false);
  // Earliest time offered, as the local "YYYY-MM-DDTHH:mm" a datetime-local input expects (the server enforces 5 minutes).
  const [minTime] = useState(() => new Date(Date.now() + 6 * 60_000 - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16));

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/publish?generationId=${encodeURIComponent(generationId)}`, { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as ListResponse;
      if (res.ok && json.data) {
        setList(json.data);
        setEnabled(Boolean(json.meta?.publishing?.enabled));
      }
    } catch {
      // Offline: keep what is shown.
    }
  }, [generationId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the post's publications once on mount
    void load();
  }, [load]);

  // Keep checking while something is on its way out.
  const pending = list.some((p) => p.status === "queued" || p.status === "running");
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(() => void load(), 3000);
    return () => clearInterval(timer);
  }, [pending, load]);

  // Platforms with a live, scheduled or waiting publication can not be sent again.
  const taken = new Set(list.filter((p) => p.status !== "failed").map((p) => p.platform));
  const open = choices.filter((p) => !taken.has(p));
  const platform = picked && open.includes(picked) ? picked : (open[0] ?? null);

  const publish = async () => {
    if (!platform) return;
    setBusy(true);
    try {
      const res = await fetch("/api/publish", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ generationId, platform, ...(scheduling && when ? { scheduledFor: new Date(when).toISOString() } : {}) }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: Publication; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? t("post.publish.couldNot"));
      toast.success(scheduling && when ? t("post.publish.status.scheduled") : t("post.publish.sending", { platform: PLATFORM_META[platform].label }));
      setList((l) => [json.data!, ...l]);
      setScheduling(false);
      setWhen("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("post.publish.couldNot"));
    } finally {
      setBusy(false);
    }
  };

  if (!enabled || choices.length === 0) return null;

  return (
    <div className="space-y-4 border-t border-border pt-6">
      {platform && (
        <div className="space-y-3">
          {open.length > 1 && (
            <div className="flex flex-wrap gap-2">
              {open.map((p) => (
                <button
                  key={p}
                  type="button"
                  aria-pressed={platform === p}
                  onClick={() => setPicked(p)}
                  className={cn(
                    "min-h-10 rounded-full border-[1.5px] px-4 py-2 text-sm font-medium transition-colors",
                    platform === p ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
                  )}
                >
                  {PLATFORM_META[p].label}
                </button>
              ))}
            </div>
          )}

          {scheduling && (
            <div className="space-y-1.5">
              <Label htmlFor="publish-when" className="text-sm text-muted-foreground">
                {t("post.publish.when")}
              </Label>
              <Input id="publish-when" className="h-12 px-5" type="datetime-local" value={when} min={minTime} onChange={(e) => setWhen(e.target.value)} />
            </div>
          )}

          <Button className="h-14 w-full gap-2 text-base shadow-lg shadow-primary/25" onClick={publish} disabled={busy || (scheduling && !when)}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : scheduling ? <Clock className="size-4" /> : <Send className="size-4" />}
            {scheduling ? t("post.publish.schedule") : t("post.publish.postTo", { platform: PLATFORM_META[platform].label })}
          </Button>

          <button
            type="button"
            onClick={() => {
              setScheduling((s) => !s);
              setWhen("");
            }}
            className="text-sm font-semibold text-primary hover:underline"
          >
            {scheduling ? t("post.publish.postNow") : t("post.publish.chooseTime")}
          </button>
        </div>
      )}

      {list.length > 0 && (
        <ul className="space-y-2.5">
          {list.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[15px]">
              <Badge variant={p.status === "failed" ? "destructive" : "secondary"} className="gap-1.5">
                {p.status === "published" ? <Check className="size-3" /> : p.status === "failed" ? <CircleAlert className="size-3" /> : p.status === "scheduled" ? <Clock className="size-3" /> : <Loader2 className="size-3 animate-spin" />}
                {t(STATUS_KEY[p.status])}
              </Badge>
              <span>{PLATFORM_META[p.platform].label}</span>
              {p.status === "scheduled" && p.scheduledFor && (
                <span className="text-muted-foreground">{t("post.publish.forTime", { when: new Date(p.scheduledFor).toLocaleString(locale === "hi" ? "hi-IN" : "en-IN", { dateStyle: "medium", timeStyle: "short" }) })}</span>
              )}
              {p.permalink && (
                <a href={p.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                  {t("post.publish.view")} <ExternalLink className="size-3" />
                </a>
              )}
              {p.status === "failed" && p.error && <span className="basis-full text-sm text-destructive">{p.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
