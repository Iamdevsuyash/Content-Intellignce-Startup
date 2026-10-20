"use client";

import { ArrowUp, Briefcase, CalendarCheck, CheckCircle2, Circle, ExternalLink, Globe, Lightbulb, Loader2, Package, RefreshCw, Send, Sparkles, Swords, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Markdown } from "@/components/shared/markdown";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { aiHeaders } from "@/lib/ai/browser";
import type { CoworkerBriefContent } from "@/lib/coworker/schemas";
import type { CoworkerBrief, WebSource } from "@/lib/types";
import { cn } from "@/lib/utils";

interface ChatTurn {
  role: "user" | "assistant";
  content: string;
  sources?: WebSource[];
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...aiHeaders(), ...(init?.headers ?? {}) } });
  const json = (await res.json()) as { data?: T; error?: string };
  if (!res.ok || json.data === undefined) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

const HORIZON: Record<string, string> = { now: "Act now", "next-3-months": "Next 3 months", seasonal: "Seasonal" };
const PRIORITY_TONE: Record<string, string> = { high: "bg-rose-500/15 text-rose-600 dark:text-rose-300", medium: "bg-amber-500/15 text-amber-700 dark:text-amber-300", low: "bg-muted text-muted-foreground" };

export function CoworkerView({ businessName, welcome, suggestions }: { businessName: string; welcome: boolean; suggestions: string[] }) {
  const [brief, setBrief] = useState<CoworkerBrief | null>(null);
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useLocalStorage<string[]>(`sitare.coworker.done.${businessName}`, []);
  const [chat, setChat] = useLocalStorage<ChatTurn[]>(`sitare.coworker.chat.${businessName}`, []);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const poll = useRef<ReturnType<typeof setTimeout> | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const b = await api<CoworkerBrief>("/api/coworker/brief");
        if (cancelled) return;
        setBrief(b);
        if (b.status === "generating") poll.current = setTimeout(tick, 2500);
      } catch (err) {
        toast.error(err instanceof Error ? err.message : "Could not load the brief");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    tick();
    return () => {
      cancelled = true;
      if (poll.current) clearTimeout(poll.current);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [chat.length]);

  const refresh = async () => {
    try {
      const before = brief?.id;
      await api("/api/coworker/brief", { method: "POST" });
      setBrief((b) => (b ? { ...b, status: "generating" } : b));
      const wait = async () => {
        const b = await api<CoworkerBrief>("/api/coworker/brief");
        if (b.id === before || b.status === "generating") poll.current = setTimeout(wait, 2500);
        else setBrief(b);
      };
      poll.current = setTimeout(wait, 2500);
      toast.success("Refreshing your brief with the latest trends…");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not refresh");
    }
  };

  const ask = async (text: string) => {
    const content = text.trim();
    if (!content || sending) return;
    const next: ChatTurn[] = [...chat, { role: "user", content }];
    setChat(next);
    setDraft("");
    setSending(true);
    try {
      const r = await api<{ reply: string; sources: WebSource[] }>("/api/coworker/chat", {
        method: "POST",
        body: JSON.stringify({ messages: next.slice(-12).map(({ role, content }) => ({ role, content })) }),
      });
      setChat([...next, { role: "assistant", content: r.reply, sources: r.sources }]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "The co-worker could not answer");
      setChat(chat);
    } finally {
      setSending(false);
    }
  };

  const content = brief?.status === "ready" ? (brief.content as CoworkerBriefContent) : null;
  const toggle = (key: string) => setDone(done.includes(key) ? done.filter((k) => k !== key) : [...done, key]);

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_400px]">
      <div className="min-w-0 space-y-4">
        {welcome && (
          <Card className="border-primary/30 bg-primary/5 flex-row items-start gap-3 p-4">
            <Sparkles className="text-primary mt-0.5 size-5 shrink-0" />
            <div className="text-sm">
              <p className="font-medium">Welcome to NexoraLabsAI, {businessName}!</p>
              <p className="text-muted-foreground">Your co-worker started researching your business the moment you registered. Add your brand details in Settings and it gets sharper.</p>
            </div>
          </Card>
        )}

        {loading || !brief || brief.status === "generating" ? (
          <Card className="gap-3 p-5">
            <div className="flex items-center gap-2 text-sm font-medium">
              <Loader2 className="text-primary size-4 animate-spin" /> Researching trends, products and your local competition…
            </div>
            <Skeleton className="h-16 w-full" />
            <div className="grid gap-3 md:grid-cols-2">
              <Skeleton className="h-40" />
              <Skeleton className="h-40" />
            </div>
          </Card>
        ) : brief.status === "failed" || !content ? (
          <Card className="items-start gap-3 p-5">
            <p className="text-sm">The brief could not be built: {brief.error ?? "unknown error"}</p>
            <Button size="sm" onClick={refresh} className="gap-1.5">
              <RefreshCw className="size-3.5" /> Try again
            </Button>
          </Card>
        ) : (
          <>
            <Card className="gap-3 p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2 text-sm font-medium">
                  <Briefcase className="size-4" /> Your business brief
                </span>
                <div className="flex items-center gap-2">
                  <Badge variant="outline" className="text-[10px]">
                    {brief.provider === "playbook" ? "Industry playbook" : brief.provider} · {new Date(brief.updatedAt).toLocaleDateString()}
                  </Badge>
                  <Button size="sm" variant="outline" onClick={refresh} className="gap-1.5">
                    <RefreshCw className="size-3.5" /> Refresh
                  </Button>
                </div>
              </div>
              <p className="text-sm leading-relaxed">{content.summary}</p>
            </Card>

            <Section icon={TrendingUp} title="Trends coming in your field">
              <div className="grid gap-3 md:grid-cols-2">
                {content.trends.map((t, i) => {
                  const src = t.sourceIndex !== null ? brief.sources[t.sourceIndex] : undefined;
                  return (
                    <div key={i} className="space-y-1.5 rounded-lg border p-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-medium">{t.title}</span>
                        <Badge variant="secondary" className="shrink-0 text-[10px]">
                          {HORIZON[t.horizon]}
                        </Badge>
                      </div>
                      <p className="text-muted-foreground text-xs">{t.why}</p>
                      <p className="text-xs">
                        <span className="font-medium">Do this:</span> {t.action}
                      </p>
                      {src && (
                        <a href={src.url} target="_blank" rel="noreferrer noopener" className="text-primary inline-flex items-center gap-1 text-[11px] hover:underline">
                          <ExternalLink className="size-3" /> {src.title.slice(0, 60)}
                        </a>
                      )}
                    </div>
                  );
                })}
              </div>
            </Section>

            <div className="grid gap-4 lg:grid-cols-2">
              <Section icon={Package} title="Pre-packed products worth stocking">
                <ul className="space-y-2">
                  {content.products.map((p, i) => (
                    <li key={i} className="text-sm">
                      <span className="font-medium">{p.name}</span> <span className="text-muted-foreground text-xs">· {p.category}</span>
                      <p className="text-muted-foreground text-xs">{p.why}</p>
                    </li>
                  ))}
                </ul>
              </Section>

              <Section icon={CalendarCheck} title="This week's plan">
                <ul className="space-y-1.5">
                  {content.weeklyPlan.map((d, i) => {
                    const key = `${brief.id}:plan:${i}`;
                    return (
                      <li key={i}>
                        <button onClick={() => toggle(key)} className="flex w-full items-start gap-2 text-left text-sm">
                          {done.includes(key) ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" /> : <Circle className="text-muted-foreground mt-0.5 size-4 shrink-0" />}
                          <span className={cn(done.includes(key) && "text-muted-foreground line-through")}>
                            <span className="font-medium">{d.day}:</span> {d.task}
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </Section>
            </div>

            <Section icon={Swords} title="Stay ahead of the competition">
              <ul className="space-y-2">
                {content.moves.map((m, i) => {
                  const key = `${brief.id}:move:${i}`;
                  return (
                    <li key={i}>
                      <button onClick={() => toggle(key)} className="flex w-full items-start gap-2 text-left text-sm">
                        {done.includes(key) ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-emerald-500" /> : <Circle className="text-muted-foreground mt-0.5 size-4 shrink-0" />}
                        <span className={cn("flex-1", done.includes(key) && "text-muted-foreground line-through")}>
                          <span className="font-medium">{m.area}:</span> {m.action}
                        </span>
                        <span className={cn("rounded px-1.5 py-0.5 text-[10px] font-medium capitalize", PRIORITY_TONE[m.priority])}>{m.priority}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Section>

            <div className="grid gap-4 lg:grid-cols-2">
              <Section icon={Lightbulb} title="Post ideas">
                <div className="flex flex-wrap gap-2">
                  {content.contentIdeas.map((idea, i) => (
                    <Link key={i} href={`/generator?tab=post&topic=${encodeURIComponent(idea)}`} className="hover:bg-muted rounded-full border px-3 py-1 text-xs">
                      {idea} →
                    </Link>
                  ))}
                </div>
              </Section>
              {content.customerTipIdeas.length > 0 && (
                <Section icon={Send} title="Tips to send your customers">
                  <div className="flex flex-wrap gap-2">
                    {content.customerTipIdeas.map((tip, i) => (
                      <Link key={i} href={`/customers?tip=${encodeURIComponent(tip)}`} className="hover:bg-muted rounded-full border px-3 py-1 text-xs">
                        {tip} →
                      </Link>
                    ))}
                  </div>
                </Section>
              )}
            </div>

            {brief.sources.length > 0 && (
              <Section icon={Globe} title="Sources">
                <ol className="space-y-1 text-xs">
                  {brief.sources.map((s, i) => (
                    <li key={i}>
                      [{i}]{" "}
                      <a href={s.url} target="_blank" rel="noreferrer noopener" className="text-primary hover:underline">
                        {s.title}
                      </a>
                    </li>
                  ))}
                </ol>
              </Section>
            )}
          </>
        )}
      </div>

      <Card className="flex h-[calc(100dvh-10rem)] min-h-[520px] flex-col gap-0 p-0 xl:sticky xl:top-20">
        <div className="flex items-center justify-between border-b p-4">
          <span className="text-sm font-medium">Ask your co-worker</span>
          {chat.length > 0 && (
            <Button size="sm" variant="ghost" onClick={() => setChat([])}>
              Clear
            </Button>
          )}
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4">
          {chat.length === 0 && (
            <div className="space-y-2">
              <p className="text-muted-foreground text-sm">Ask about trends, stock, competitors, pricing, customer messages — anything about running {businessName}.</p>
              {suggestions.map((s) => (
                <button key={s} onClick={() => ask(s)} className="hover:bg-muted block w-full rounded-md border px-3 py-2 text-left text-sm">
                  {s}
                </button>
              ))}
            </div>
          )}
          {chat.map((m, i) => (
            <div key={i} className={cn("rounded-lg px-3 py-2", m.role === "user" ? "bg-primary text-primary-foreground ml-8" : "bg-muted mr-4")}>
              {m.role === "assistant" ? <Markdown text={m.content} /> : <p className="text-sm whitespace-pre-wrap">{m.content}</p>}
              {m.sources && m.sources.length > 0 && (
                <div className="mt-2 space-y-0.5 border-t pt-2">
                  {m.sources.map((s, n) => (
                    <a key={n} href={s.url} target="_blank" rel="noreferrer noopener" className="text-primary block truncate text-[11px] hover:underline">
                      [{n}] {s.title}
                    </a>
                  ))}
                </div>
              )}
            </div>
          ))}
          {sending && (
            <div className="text-muted-foreground flex items-center gap-2 text-sm">
              <Loader2 className="size-4 animate-spin" /> Thinking…
            </div>
          )}
          <div ref={endRef} />
        </div>
        <form
          className="flex items-end gap-2 border-t p-3"
          onSubmit={(e) => {
            e.preventDefault();
            ask(draft);
          }}
        >
          <Textarea
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                ask(draft);
              }
            }}
            rows={2}
            placeholder="e.g. What should I stock for the monsoon?"
            className="min-h-0 resize-none"
          />
          <Button type="submit" size="icon" disabled={sending || !draft.trim()} aria-label="Send">
            <ArrowUp className="size-4" />
          </Button>
        </form>
      </Card>
    </div>
  );
}

function Section({ icon: Icon, title, children }: { icon: typeof TrendingUp; title: string; children: React.ReactNode }) {
  return (
    <Card className="gap-3 p-5">
      <span className="flex items-center gap-2 text-sm font-medium">
        <Icon className="size-4" /> {title}
      </span>
      {children}
    </Card>
  );
}
