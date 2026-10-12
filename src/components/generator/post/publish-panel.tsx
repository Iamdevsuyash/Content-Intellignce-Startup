"use client";

import { useCallback, useEffect, useState } from "react";
import { Check, CircleAlert, Clock, ExternalLink, Loader2, Send } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { Platform, Publication } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Platforms a post can go to from here; the server only accepts the ones the business uses. */
const PUBLISHABLE: Platform[] = ["instagram", "facebook", "youtube"];

interface ListResponse {
  data?: Publication[];
  meta?: { publishing?: { enabled: boolean; provider: string | null } };
  error?: string;
}

const STATUS_LABEL: Record<Publication["status"], string> = { queued: "Waiting", running: "Posting…", scheduled: "Scheduled", published: "Published", failed: "Failed" };

/** Publish a finished post or video to the business's social accounts, now or at a chosen time. */
export function PublishPanel({ generationId, platforms }: { generationId: string; platforms: Platform[] }) {
  const choices = PUBLISHABLE.filter((p) => platforms.includes(p));
  const [list, setList] = useState<Publication[]>([]);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [platform, setPlatform] = useState<Platform | null>(choices[0] ?? null);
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
    const t = setInterval(() => void load(), 3000);
    return () => clearInterval(t);
  }, [pending, load]);

  const publish = async () => {
    if (!platform) return;
    setBusy(true);
    try {
      const res = await fetch("/api/publish", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ generationId, platform, ...(when ? { scheduledFor: new Date(when).toISOString() } : {}) }),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: Publication; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Could not publish");
      toast.success(when ? "Scheduled" : "Sending to " + platform);
      setList((l) => [json.data!, ...l]);
      setWhen("");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not publish");
    } finally {
      setBusy(false);
    }
  };

  if (enabled === null) return null;
  if (!enabled) {
    return (
      <Card className="gap-1 p-5">
        <h3 className="text-base font-semibold">Publish</h3>
        <p className="text-sm text-muted-foreground">Publishing is not set up on this server yet. Download the post to share it yourself.</p>
      </Card>
    );
  }
  if (choices.length === 0) return null;

  // Platforms with a live, scheduled or waiting publication can not be sent again.
  const taken = new Set(list.filter((p) => p.status !== "failed").map((p) => p.platform));

  return (
    <Card className="gap-4 p-5">
      <div>
        <h3 className="text-base font-semibold">Publish</h3>
        <p className="text-sm text-muted-foreground">Post it straight to your account, now or at a time you choose.</p>
      </div>

      <div className="flex flex-wrap gap-2">
        {choices.map((p) => (
          <button
            key={p}
            type="button"
            disabled={taken.has(p)}
            onClick={() => setPlatform(p)}
            className={cn(
              "rounded-full border px-3.5 py-1.5 text-sm font-medium capitalize transition-colors disabled:cursor-not-allowed disabled:opacity-50",
              platform === p ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-foreground/30",
            )}
          >
            {p}
            {taken.has(p) ? " ✓" : ""}
          </button>
        ))}
      </div>

      <div className="grid items-end gap-3 sm:grid-cols-[1fr_auto]">
        <div className="space-y-1.5">
          <Label htmlFor="publish-when">
            Schedule <span className="ml-1 text-[11px] font-normal text-muted-foreground">Leave empty to post now</span>
          </Label>
          <Input id="publish-when" type="datetime-local" value={when} min={minTime} onChange={(e) => setWhen(e.target.value)} />
        </div>
        <Button className="h-9 gap-2" onClick={publish} disabled={busy || !platform || (platform ? taken.has(platform) : false)}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : when ? <Clock className="size-4" /> : <Send className="size-4" />}
          {when ? "Schedule" : "Publish now"}
        </Button>
      </div>

      {list.length > 0 && (
        <ul className="space-y-2 border-t pt-3">
          {list.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 text-sm">
              <Badge variant={p.status === "failed" ? "destructive" : "secondary"} className="gap-1 capitalize">
                {p.status === "published" ? <Check className="size-3" /> : p.status === "failed" ? <CircleAlert className="size-3" /> : p.status === "scheduled" ? <Clock className="size-3" /> : <Loader2 className="size-3 animate-spin" />}
                {STATUS_LABEL[p.status]}
              </Badge>
              <span className="capitalize">{p.platform}</span>
              {p.status === "scheduled" && p.scheduledFor && <span className="text-muted-foreground">for {new Date(p.scheduledFor).toLocaleString()}</span>}
              {p.permalink && (
                <a href={p.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary hover:underline">
                  View <ExternalLink className="size-3" />
                </a>
              )}
              {p.status === "failed" && p.error && <span className="basis-full text-xs text-destructive">{p.error}</span>}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
