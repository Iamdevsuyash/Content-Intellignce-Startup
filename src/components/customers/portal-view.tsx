"use client";

import { ArrowUp, Bot, Loader2, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { PublicPortalView } from "@/lib/customers/portal";
import { MessageCard } from "./message-card";

/** The customer's private page: messages from the business and a chat with its assistant. */
export function PortalView({ token, initial }: { token: string; initial: PublicPortalView }) {
  const [view, setView] = useState(initial);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const brand = initial.business.colors[0] ?? "#0f766e";

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [view.messages.length]);

  const refresh = async () => {
    const res = await fetch(`/api/portal/${token}`, { cache: "no-store" });
    const json = (await res.json()) as { data?: PublicPortalView };
    if (json.data) setView(json.data);
  };

  const send = async () => {
    const message = draft.trim();
    if (!message || sending) return;
    setSending(true);
    setError(null);
    const now = new Date().toISOString();
    setView((v) => ({ ...v, messages: [...v.messages, { id: `tmp_${now}`, kind: "chat", sender: "customer", title: "", body: message, data: {}, createdAt: now, readAt: null }] }));
    setDraft("");
    try {
      const res = await fetch(`/api/portal/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ message }) });
      const json = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Could not send");
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not send");
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="bg-background text-foreground flex min-h-dvh flex-col">
      <header className="px-4 py-4 text-white" style={{ background: brand }}>
        <div className="mx-auto flex max-w-2xl items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-white/20 text-lg font-semibold">{view.business.name.charAt(0)}</span>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-semibold">{view.business.name}</h1>
            <p className="truncate text-xs opacity-85">
              {view.business.location} · {view.business.handle}
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-2xl flex-1 space-y-3 px-4 py-4">
        <p className="text-sm">
          Hi {view.customer.firstName} 👋 Your {view.business.healthcare ? "prescriptions, care tips" : "tips"} and reminders from {view.business.name} are below.
        </p>
        {view.assistant.enabled && (
          <div className="flex justify-start">
            <div className="bg-muted max-w-[85%] rounded-2xl px-3 py-2 text-sm">
              <span className="text-muted-foreground mb-0.5 flex items-center gap-1 text-[10px] font-medium">
                <Bot className="size-3" /> {view.assistant.name}
              </span>
              {view.assistant.greeting}
            </div>
          </div>
        )}
        {view.messages.map((m) => (
          <MessageCard key={m.id} m={m} viewer="customer" />
        ))}
        {sending && (
          <div className="text-muted-foreground flex items-center gap-2 text-sm">
            <Loader2 className="size-4 animate-spin" /> {view.assistant.name} is typing…
          </div>
        )}
        {error && <p className="text-destructive text-sm">{error}</p>}
        <div ref={endRef} />
      </main>

      {view.assistant.enabled ? (
        <footer className="bg-background/95 sticky bottom-0 border-t px-4 py-3 backdrop-blur">
          <form
            className="mx-auto flex max-w-2xl items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
          >
            <Textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              rows={1}
              maxLength={1000}
              placeholder={view.business.healthcare ? "Ask about your prescription, diet or next visit…" : "Ask a question…"}
              className="min-h-10 resize-none"
            />
            <Button type="submit" size="icon" disabled={sending || !draft.trim()} style={{ background: brand }} aria-label="Send">
              <ArrowUp className="size-4" />
            </Button>
          </form>
          <p className="text-muted-foreground mx-auto mt-2 flex max-w-2xl items-center gap-1 text-[10px]">
            <ShieldCheck className="size-3" /> Private to you. {view.business.healthcare ? "The assistant is not a doctor; in an emergency call 112 or 108." : ""}
          </p>
        </footer>
      ) : null}
    </div>
  );
}
