"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AlertCircle, Check, CheckCheck, Clock, FlaskConical, Inbox, Send } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { formatPhone } from "@/lib/retention/phone";
import type { InboxListItem, InboxThread } from "@/lib/whatsapp/inbox";
import type { WaMessage } from "@/lib/whatsapp/types";
import { cn } from "@/lib/utils";
import { formatDateTime, waApi } from "./api";
import type { BoardContext } from "./whatsapp-board";

/** How often the open inbox checks for new messages. */
const POLL_MS = 10_000;
const MAX_REPLY = 4096;

const displayName = (c: Pick<InboxListItem, "phone" | "profileName"> & { contactName?: string | null }) => c.contactName || c.profileName || formatPhone(c.phone);

const TYPE_LABEL: Record<string, string> = {
  image: "Photo",
  video: "Video",
  audio: "Voice note",
  document: "Document",
  sticker: "Sticker",
  location: "Location",
  contacts: "Shared contact",
  unsupported: "A message type this inbox cannot show",
};

function StatusMark({ m }: { m: WaMessage }) {
  if (m.status === "failed") return <AlertCircle className="size-3.5 text-destructive" aria-label="Failed" />;
  if (m.status === "read") return <CheckCheck className="size-3.5 text-sky-500" aria-label="Read" />;
  if (m.status === "delivered") return <CheckCheck className="size-3.5" aria-label="Delivered" />;
  if (m.status === "sent") return <Check className="size-3.5" aria-label="Sent" />;
  return <Clock className="size-3" aria-label="Sending" />;
}

function Bubble({ m, timeZone }: { m: WaMessage; timeZone: string }) {
  const out = m.direction === "out";
  const label = TYPE_LABEL[m.type];
  return (
    <div className={cn("flex", out ? "justify-end" : "justify-start")}>
      <div className={cn("max-w-[80%] rounded-lg px-3 py-2 text-sm shadow-sm", out ? "bg-primary/10" : "bg-surface border border-border", m.status === "failed" && "border border-destructive/40")}>
        {label && <div className="mb-0.5 text-xs font-medium text-muted-foreground">{label}{m.type !== "unsupported" && " (open WhatsApp to see it)"}</div>}
        {m.body && <p className="whitespace-pre-wrap break-words">{m.body}</p>}
        <div className="mt-1 flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
          {formatDateTime(m.createdAt, timeZone)}
          {out && <StatusMark m={m} />}
        </div>
        {m.status === "failed" && m.error && <p className="mt-1 text-xs text-destructive">{m.error}</p>}
      </div>
    </div>
  );
}

/** Test mode only: makes a customer "write" to the business, through the same handler real webhooks use. */
function SimulateCustomer({ onDone }: { onDone: () => Promise<void> }) {
  const [phone, setPhone] = useState("");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await waApi("POST", "/inbox/simulate", { phone, text, name: "Test customer" });
      setText("");
      await onDone();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not simulate");
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-dashed border-border p-2 text-xs">
      <FlaskConical className="size-4 text-muted-foreground" />
      <span className="text-muted-foreground">Test mode: pretend a customer writes</span>
      <Input className="h-8 w-40" placeholder="98765 43210" value={phone} onChange={(e) => setPhone(e.target.value)} />
      <Input className="h-8 min-w-40 flex-1" placeholder="Is the shop open today?" value={text} onChange={(e) => setText(e.target.value)} />
      <Button size="sm" variant="outline" disabled={busy || !phone.trim() || !text.trim()} onClick={submit}>
        Receive
      </Button>
    </div>
  );
}

export function InboxPanel({ overview, timeZone, readOnly }: BoardContext) {
  const [list, setList] = useState<InboxListItem[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [thread, setThread] = useState<InboxThread | null>(null);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const connected = overview.account?.status === "connected";

  const loadList = useCallback(async () => {
    try {
      setList(await waApi<InboxListItem[]>("GET", "/inbox"));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load the inbox");
    }
  }, []);

  const loadThread = useCallback(
    async (id: string, markRead: boolean) => {
      const t = await waApi<InboxThread>("GET", `/inbox/${id}`);
      setThread((prev) => (prev && prev.conversation.id !== id ? prev : t));
      if (markRead && !readOnly && t.conversation.unreadCount > 0) {
        await waApi("POST", `/inbox/${id}/read`);
        setList((l) => l?.map((c) => (c.id === id ? { ...c, unreadCount: 0 } : c)) ?? l);
      }
    },
    [readOnly],
  );

  const refresh = useCallback(async () => {
    await loadList();
    if (selected) await loadThread(selected, true).catch(() => undefined);
  }, [loadList, loadThread, selected]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the conversation list from the server when the tab opens
    void loadList();
  }, [loadList]);

  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [refresh]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [thread?.messages.length, thread?.conversation.id]);

  const open = async (id: string) => {
    setSelected(id);
    setThread(null);
    setDraft("");
    try {
      await loadThread(id, true);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not open the conversation");
    }
  };

  const send = async () => {
    if (!thread) return;
    setSending(true);
    try {
      const m = await waApi<WaMessage>("POST", `/inbox/${thread.conversation.id}/messages`, { text: draft });
      if (m.status === "failed") toast.error(m.error ?? "WhatsApp did not accept the message");
      else setDraft("");
      await refresh();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send");
    } finally {
      setSending(false);
    }
  };

  const unread = list?.reduce((n, c) => n + c.unreadCount, 0) ?? 0;
  const windowOpen = thread?.window.open ?? false;

  return (
    <SectionCard title="Inbox" description={list ? `${list.length} conversation${list.length === 1 ? "" : "s"}${unread ? ` · ${unread} unread` : ""} · customers' replies to your number` : "Loading…"}>
      <div className="space-y-3">
        {overview.setup.provider === "mock" && connected && !readOnly && <SimulateCustomer onDone={refresh} />}

        {list && list.length === 0 ? (
          <EmptyState
            icon={Inbox}
            title="No messages yet"
            description={connected ? "When a customer writes to your WhatsApp number, or replies to a campaign, the conversation appears here." : "Connect your WhatsApp Business Account first; customers' messages will then appear here."}
          />
        ) : (
          <div className="grid min-h-[28rem] gap-3 md:grid-cols-[18rem_1fr]">
            <ul className="max-h-[32rem] divide-y divide-border overflow-y-auto rounded-md border border-border">
              {(list ?? []).map((c) => (
                <li key={c.id}>
                  <button type="button" onClick={() => open(c.id)} className={cn("w-full px-3 py-2 text-left hover:bg-surface", selected === c.id && "bg-surface")}>
                    <div className="flex items-center justify-between gap-2">
                      <span className={cn("truncate text-sm", c.unreadCount > 0 && "font-semibold")}>{displayName(c)}</span>
                      {c.unreadCount > 0 && <Badge className="h-5 min-w-5 justify-center px-1.5">{c.unreadCount}</Badge>}
                    </div>
                    <p className="truncate text-xs text-muted-foreground">
                      {c.lastDirection === "out" && "You: "}
                      {c.lastMessagePreview || "—"}
                    </p>
                    <p className="text-[11px] text-muted-foreground">{formatDateTime(c.lastMessageAt, timeZone)}</p>
                  </button>
                </li>
              ))}
            </ul>

            <div className="flex min-h-0 flex-col rounded-md border border-border">
              {!thread ? (
                <div className="flex flex-1 items-center justify-center p-6 text-sm text-muted-foreground">{selected ? "Loading…" : "Pick a conversation"}</div>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-3 py-2">
                    <div>
                      <div className="text-sm font-medium">{thread.contact?.name || thread.conversation.profileName || formatPhone(thread.conversation.phone)}</div>
                      <div className="text-xs text-muted-foreground">{formatPhone(thread.conversation.phone)}</div>
                    </div>
                    {thread.contact ? (
                      thread.contact.consentStatus === "opted_out" ? (
                        <Badge variant="destructive">Opted out of marketing</Badge>
                      ) : thread.contact.consentStatus === "opted_in" ? (
                        <Badge>Opted in to marketing</Badge>
                      ) : (
                        <Badge variant="outline">Contact, no marketing consent</Badge>
                      )
                    ) : (
                      <Badge variant="outline">Not a saved contact</Badge>
                    )}
                  </div>

                  <div className="max-h-[24rem] flex-1 space-y-2 overflow-y-auto p-3">
                    {thread.messages.map((m) => (
                      <Bubble key={m.id} m={m} timeZone={timeZone} />
                    ))}
                    <div ref={bottom} />
                  </div>

                  <div className="space-y-2 border-t border-border p-3">
                    {windowOpen ? (
                      <p className="text-xs text-muted-foreground">You can reply freely until {formatDateTime(thread.window.closesAt, timeZone)} (24 hours after the customer&apos;s last message).</p>
                    ) : (
                      <p className="text-xs text-amber-700 dark:text-amber-400">
                        More than 24 hours have passed since this customer last wrote, so WhatsApp only allows an approved template now. Send one from Campaigns, or wait for the customer to write again.
                      </p>
                    )}
                    <div className="flex items-end gap-2">
                      <Textarea
                        value={draft}
                        onChange={(e) => setDraft(e.target.value.slice(0, MAX_REPLY))}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey && draft.trim() && !sending) {
                            e.preventDefault();
                            void send();
                          }
                        }}
                        placeholder={readOnly ? "Replying is not available here" : "Type a reply. Enter sends, Shift+Enter adds a line."}
                        disabled={readOnly || !windowOpen || !connected || sending}
                        rows={2}
                        className="min-h-0 resize-none"
                      />
                      <Button onClick={send} disabled={readOnly || !windowOpen || !connected || sending || !draft.trim()}>
                        <Send className="size-4" /> Send
                      </Button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    </SectionCard>
  );
}
