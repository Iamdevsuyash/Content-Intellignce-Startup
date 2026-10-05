"use client";

import { AnimatePresence, motion } from "framer-motion";
import { ArrowUp, Bot, Plus, Sparkles, TrendingUp, User } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AIMetaBadge } from "@/components/shared/ai-meta";
import { TrendLabelBadge } from "@/components/shared/badges";
import { Logo } from "@/components/shared/logo";
import { Button } from "@/components/ui/button";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { fmtNum } from "@/lib/analytics/aggregate";
import { callAI, type AIMeta } from "@/lib/ai/browser";
import { FEATURES } from "@/lib/features";
import type { ChatMessage, TrendLabel } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Markdown } from "./markdown";

const SUGGESTIONS = [
  "What should I post this week?",
  "Why are my reels not performing?",
  "Give me 5 content ideas for this month",
  "What trends should I use right now?",
  "How can I improve engagement?",
  "What are my competitors doing better?",
];

const ASK_ABOUT = [
  { label: "Weekly plan", q: "Plan my posts for the next 7 days with hooks and posting times." },
  { label: "Reels audit", q: "Audit my reels: what's working, what's not, and 3 fixes." },
  { label: "Trend picks", q: "Which 3 trends should I act on this week and why?" },
  { label: "Competitor gaps", q: "Where are competitors beating me and how do I close the gap?" },
  { label: "Growth plan", q: "Give me a 30-day plan to reach 25K followers." },
];

interface Stats {
  followers: number;
  reach: number;
  reachDelta: number;
  engagementRate: number;
  contentScore: number;
  topTrend: { name: string; score: number; label: TrendLabel } | null;
}

interface Props {
  workspaceName: string;
  stats: Stats;
}

export function StrategistChat({ workspaceName, stats }: Props) {
  const params = useSearchParams();
  const initialQ = params.get("q");
  const [messages, setMessages, hydrated] = useLocalStorage<ChatMessage[]>("sitare.chat.messages", []);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [meta, setMeta] = useState<AIMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const autoSent = useRef(false);

  const send = useCallback(
    async (text: string) => {
      const content = text.trim();
      if (!content || loading) return;
      const userMsg: ChatMessage = { id: `m_${Date.now()}`, role: "user", content, createdAt: new Date().toISOString() };
      const next = [...messages, userMsg];
      setMessages(next);
      setInput("");
      setLoading(true);
      setError(null);
      try {
        const res = await callAI<string>("/api/ai/chat", { messages: next.slice(-12).map((m) => ({ role: m.role, content: m.content })) });
        setMeta(res.meta);
        setMessages([...next, { id: `m_${Date.now() + 1}`, role: "assistant", content: res.data, createdAt: new Date().toISOString() }]);
      } catch (err) {
        setError(err instanceof Error ? err.message : "The strategist is unavailable right now");
      } finally {
        setLoading(false);
      }
    },
    [loading, messages, setMessages],
  );

  useEffect(() => {
    if (hydrated && initialQ && !autoSent.current) {
      autoSent.current = true;
      void send(initialQ);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, initialQ]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: "smooth" });
  }, [messages, loading]);

  const resize = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "0px";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };

  return (
    <div className="grid h-[calc(100dvh-8.5rem)] min-h-[520px] gap-4 lg:grid-cols-[1fr_300px]">
      <div className="flex min-h-0 flex-col overflow-hidden rounded-xl bg-card ring-1 ring-foreground/10">
        <div className="flex items-center gap-3 border-b border-border px-4 py-3">
          <Logo className="size-9" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold tracking-tight">Sitare AI Strategist</div>
            <div className="truncate text-xs text-muted-foreground">Knows {workspaceName}&apos;s last 6 months of data, trends and competitors</div>
          </div>
          <AIMetaBadge meta={meta} className="hidden sm:inline-flex" />
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => { setMessages([]); setMeta(null); setError(null); }}>
            <Plus className="size-3.5" /> New chat
          </Button>
        </div>

        <div ref={listRef} className="flex-1 overflow-y-auto px-4 py-5 scrollbar-thin">
          {hydrated && messages.length === 0 && !loading && (
            <div className="mx-auto flex h-full max-w-xl flex-col items-center justify-center text-center">
              <span className="mb-4 rounded-full bg-primary/10 p-3 text-primary">
                <Sparkles className="size-5" />
              </span>
              <h3 className="text-base font-semibold tracking-tight">What do you want to figure out?</h3>
              <p className="mt-1 text-sm text-muted-foreground">Ask about what to post, why something isn&apos;t working, or which trends to ride. Answers use your real numbers.</p>
              <div className="mt-5 flex flex-wrap justify-center gap-2">
                {SUGGESTIONS.map((s) => (
                  <button key={s} type="button" onClick={() => send(s)} className="rounded-full border border-border bg-surface px-3 py-1.5 text-xs text-foreground/85 transition-colors hover:border-primary/40 hover:bg-accent">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div className="mx-auto max-w-3xl space-y-5">
            <AnimatePresence initial={false}>
              {messages.map((m) => (
                <motion.div key={m.id} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className={cn("flex gap-3", m.role === "user" ? "justify-end" : "justify-start")}>
                  {m.role === "assistant" && <Logo className="mt-0.5 size-7 shrink-0" />}
                  <div className={cn("max-w-[85%] rounded-2xl px-4 py-2.5", m.role === "user" ? "rounded-br-md bg-primary text-primary-foreground" : "rounded-bl-md bg-surface-raised text-foreground")}>
                    {m.role === "assistant" ? <Markdown text={m.content} /> : <p className="whitespace-pre-wrap text-sm">{m.content}</p>}
                  </div>
                  {m.role === "user" && (
                    <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
                      <User className="size-3.5" />
                    </span>
                  )}
                </motion.div>
              ))}
            </AnimatePresence>
            {loading && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex gap-3">
                <Logo className="mt-0.5 size-7 shrink-0" />
                <div className="flex items-center gap-1 rounded-2xl rounded-bl-md bg-surface-raised px-4 py-3">
                  {[0, 1, 2].map((i) => (
                    <motion.span key={i} className="size-1.5 rounded-full bg-muted-foreground" animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1.1, delay: i * 0.18 }} />
                  ))}
                </div>
              </motion.div>
            )}
            {error && <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">{error}</div>}
          </div>
        </div>

        <div className="border-t border-border p-3">
          {messages.length > 0 && !loading && (
            <div className="mb-2 flex gap-1.5 overflow-x-auto pb-1 scrollbar-thin">
              {SUGGESTIONS.slice(0, 4).map((s) => (
                <button key={s} type="button" onClick={() => send(s)} className="shrink-0 rounded-full border border-border bg-surface px-2.5 py-1 text-[11px] text-muted-foreground transition-colors hover:text-foreground">
                  {s}
                </button>
              ))}
            </div>
          )}
          <form
            className="flex items-end gap-2 rounded-xl border border-input bg-surface px-3 py-2 focus-within:border-ring"
            onSubmit={(e) => {
              e.preventDefault();
              void send(input);
            }}
          >
            <textarea
              ref={textareaRef}
              value={input}
              rows={1}
              onChange={(e) => {
                setInput(e.target.value);
                resize();
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void send(input);
                }
              }}
              placeholder="Ask the strategist… (Enter to send, Shift+Enter for a new line)"
              className="max-h-40 min-h-6 flex-1 resize-none bg-transparent py-1 text-sm outline-none placeholder:text-muted-foreground"
            />
            <Button type="submit" size="icon" disabled={loading || !input.trim()} aria-label="Send">
              <ArrowUp className="size-4" />
            </Button>
          </form>
        </div>
      </div>

      <aside className="hidden min-h-0 flex-col gap-4 overflow-y-auto lg:flex">
        <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <div className="mb-3 flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Bot className="size-3.5" /> Context the strategist sees
          </div>
          <dl className="space-y-2.5 text-sm">
            <Row label="Followers" value={fmtNum(stats.followers)} />
            <Row label="Reach (30d)" value={fmtNum(stats.reach)} sub={`${stats.reachDelta >= 0 ? "+" : ""}${stats.reachDelta}%`} subTone={stats.reachDelta >= 0 ? "success" : "destructive"} />
            <Row label="Engagement rate" value={`${stats.engagementRate}%`} />
            <Row label="Content score" value={`${stats.contentScore}/100`} />
          </dl>
          {stats.topTrend && (
            <div className="mt-4 rounded-md bg-surface p-3">
              <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wide text-muted-foreground">
                <TrendingUp className="size-3" /> Top trend
              </div>
              <div className="mt-1 text-sm font-medium leading-snug">{stats.topTrend.name}</div>
              <div className="mt-1.5 flex items-center gap-2">
                <TrendLabelBadge label={stats.topTrend.label} />
                <span className="text-xs text-muted-foreground">Opportunity {stats.topTrend.score}/100</span>
              </div>
            </div>
          )}
        </div>

        <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <div className="mb-2 text-xs font-medium text-muted-foreground">Ask about</div>
          <ul className="space-y-1">
            {ASK_ABOUT.map((a) => (
              <li key={a.label}>
                <button type="button" onClick={() => send(a.q)} className="w-full rounded-md px-2.5 py-2 text-left text-sm transition-colors hover:bg-accent">
                  {a.label}
                </button>
              </li>
            ))}
          </ul>
        </div>

        <div className="rounded-xl bg-card p-4 text-xs text-muted-foreground ring-1 ring-foreground/10">
          Ready to act?{" "}
          <Link href="/generator" className="text-primary hover:underline">
            Generate a script
          </Link>
          {FEATURES.calendar && (
            <>
              {" "}
              or{" "}
              <Link href="/calendar?generate=1" className="text-primary hover:underline">
                build a 30-day plan
              </Link>
            </>
          )}
          .
        </div>
      </aside>
    </div>
  );
}

function Row({ label, value, sub, subTone }: { label: string; value: string; sub?: string; subTone?: "success" | "destructive" }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="flex items-baseline gap-1.5 font-medium tabular">
        {value}
        {sub && <span className={cn("text-[11px]", subTone === "success" ? "text-success" : "text-destructive")}>{sub}</span>}
      </dd>
    </div>
  );
}
