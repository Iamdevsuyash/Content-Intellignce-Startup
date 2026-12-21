"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Check, ChevronDown, Copy, Link2, Loader2, MessageCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useLocale, useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

interface LinkView {
  code: string;
  url: string;
  message: string;
  clicks: number;
  lastClickAt: string | null;
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json" }, cache: "no-store" });
  const json = (await res.json().catch(() => ({}))) as { data?: T; error?: string };
  if (!res.ok || json.data === undefined) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

/**
 * A short link for this post that opens a WhatsApp chat with the business, the message naming the post,
 * and the number of times people tapped it: which posts bring enquiries.
 */
export function WaLinkPanel({ generationId, readOnly }: { generationId: string; readOnly: boolean }) {
  const t = useT();
  const locale = useLocale();
  const [expanded, setExpanded] = useState(false);
  const [state, setState] = useState<{ link: LinkView | null; hasNumber: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!expanded) return;
    let live = true;
    call<{ link: LinkView | null; hasNumber: boolean }>(`/api/wa-links?generationId=${encodeURIComponent(generationId)}`)
      .then((s) => live && setState(s))
      .catch(() => live && toast.error(t("post.waLink.loadFailed")));
    return () => {
      live = false;
    };
  }, [expanded, generationId, t]);

  const make = async () => {
    setBusy(true);
    try {
      const link = await call<LinkView>("/api/wa-links", { method: "POST", body: JSON.stringify({ generationId }) });
      setState((s) => ({ hasNumber: s?.hasNumber ?? true, link }));
    } catch {
      toast.error(t("post.waLink.makeFailed"));
    } finally {
      setBusy(false);
    }
  };

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
      toast.success(t("post.waLink.copied"));
    } catch {
      toast.error(t("post.result.copyFailed"));
    }
  };

  const link = state?.link;
  const lastTap = link?.lastClickAt ? new Date(link.lastClickAt).toLocaleDateString(locale === "hi" ? "hi-IN" : "en-IN", { day: "numeric", month: "short" }) : null;

  return (
    <div>
      <Button variant="outline" className="h-11 w-full justify-between gap-2 text-[15px]" onClick={() => setExpanded((e) => !e)} aria-expanded={expanded} aria-controls="post-walink">
        <span className="flex items-center gap-2">
          <MessageCircle className="size-4 text-muted-foreground" /> {t("post.waLink.title")}
        </span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", expanded && "rotate-180")} />
      </Button>

      {expanded && (
        <Card id="post-walink" className="mt-3 gap-4 p-4">
          <p className="text-sm text-muted-foreground">{t("post.waLink.subtitle")}</p>

          {!state ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" aria-label={t("post.waLink.loading")} />
          ) : !state.hasNumber ? (
            <p className="text-sm">
              {t("post.waLink.needsNumber")}{" "}
              <Link href="/settings" className="font-medium text-primary hover:underline">
                {t("post.waLink.openSettings")}
              </Link>
            </p>
          ) : link ? (
            <div className="space-y-3">
              <div className="flex gap-2">
                <code className="min-w-0 flex-1 truncate rounded-2xl bg-muted px-3 py-2.5 text-sm" data-testid="walink-url">
                  {link.url}
                </code>
                <Button variant="outline" className="h-11 shrink-0 gap-2" onClick={() => copy(link.url)}>
                  {copied ? <Check className="size-4 text-success" /> : <Copy className="size-4" />} {t("post.waLink.copy")}
                </Button>
              </div>
              <p className="text-sm" data-testid="walink-clicks">
                <span className="font-medium">{t("post.waLink.taps", { n: link.clicks })}</span>
                {lastTap && <span className="text-muted-foreground"> · {t("post.waLink.lastTap", { date: lastTap })}</span>}
              </p>
              <div className="space-y-1">
                <p className="text-xs font-medium">{t("post.waLink.messageLabel")}</p>
                <p className="rounded-2xl bg-muted px-3 py-2 text-xs text-muted-foreground">{link.message}</p>
              </div>
            </div>
          ) : (
            <Button className="h-11 gap-2" onClick={make} disabled={busy || readOnly}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Link2 className="size-4" />} {t("post.waLink.make")}
            </Button>
          )}

          <div className="space-y-1.5 text-sm">
            <p className="font-medium">{t("post.waLink.whereTitle")}</p>
            <ul className="list-disc space-y-1 pl-5 text-muted-foreground">
              <li>{t("post.waLink.where1")}</li>
              <li>{t("post.waLink.where2")}</li>
              <li>{t("post.waLink.where3")}</li>
            </ul>
            <p className="text-xs text-muted-foreground">{t("post.waLink.countNote")}</p>
          </div>
        </Card>
      )}
    </div>
  );
}
