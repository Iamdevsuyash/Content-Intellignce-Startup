"use client";

import { Bot, Copy, Link2, Loader2, MessageCircle, Plus, RefreshCw, Search, Send, Settings2, ShieldCheck, ShieldOff, Sparkles, Trash2, Users } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { aiHeaders } from "@/lib/ai/browser";
import type { AssistantSettings, Customer, CustomerMessage, PrescriptionItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { MessageCard } from "./message-card";

type Row = Customer & { portalUrl: string; unread: number; lastMessageAt: string | null };
type Detail = { customer: Customer & { portalUrl: string }; messages: CustomerMessage[] };
interface Share {
  whatsapp: string;
  sms: string | null;
  email: string | null;
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...aiHeaders(), ...(init?.headers ?? {}) } });
  const json = (await res.json()) as { data?: T; error?: string };
  if (!res.ok || json.data === undefined) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

const emptyItem = (): PrescriptionItem => ({ medicine: "", dose: "", frequency: "", duration: "", instructions: "" });

export function CustomersView({ healthcare, businessName, initialTip }: { healthcare: boolean; businessName: string; initialTip?: string }) {
  const people = healthcare ? "patients" : "customers";
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [adding, setAdding] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [lastShare, setLastShare] = useState<Share | null>(null);

  const loadRows = useCallback(async () => {
    try {
      const list = await api<Row[]>("/api/customers");
      setRows(list);
      setSelected((s) => s ?? list[0]?.id ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load customers");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    try {
      setDetail(await api<Detail>(`/api/customers/${id}`));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not load");
    }
  }, []);

  useEffect(() => {
    api<Row[]>("/api/customers")
      .then((list) => {
        setRows(list);
        setSelected((s) => s ?? list[0]?.id ?? null);
      })
      .catch((err) => toast.error(err instanceof Error ? err.message : "Could not load customers"))
      .finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!selected) return;
    api<Detail>(`/api/customers/${selected}`)
      .then(setDetail)
      .catch((err) => toast.error(err instanceof Error ? err.message : "Could not load"));
  }, [selected]);

  const select = (id: string) => {
    setLastShare(null);
    setSelected(id);
  };

  const filtered = rows.filter((r) => `${r.name} ${r.phone} ${r.email} ${r.tags.join(" ")}`.toLowerCase().includes(query.toLowerCase()));

  const afterSend = async (share?: Share) => {
    if (share) setLastShare(share);
    if (selected) await loadDetail(selected);
    loadRows();
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button onClick={() => setAdding(true)} className="gap-1.5">
          <Plus className="size-4" /> Add {healthcare ? "patient" : "customer"}
        </Button>
        <Button variant="outline" onClick={() => setBroadcastOpen(true)} className="gap-1.5" disabled={!rows.length}>
          <Users className="size-4" /> Send to all
        </Button>
        <Button variant="outline" onClick={() => setSettingsOpen(true)} className="gap-1.5">
          <Settings2 className="size-4" /> Assistant settings
        </Button>
        <span className="text-muted-foreground ml-auto flex items-center gap-1 text-xs">
          <ShieldCheck className="size-3.5" /> Messages go only to {people} who gave consent
        </span>
      </div>

      <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
        <Card className="gap-2 p-3">
          <div className="relative">
            <Search className="text-muted-foreground absolute top-2.5 left-2.5 size-4" />
            <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={`Search ${people}`} className="pl-8" />
          </div>
          {loading ? (
            <div className="text-muted-foreground flex items-center gap-2 p-3 text-sm">
              <Loader2 className="size-4 animate-spin" /> Loading…
            </div>
          ) : filtered.length === 0 ? (
            <p className="text-muted-foreground p-3 text-sm">No {people} yet. Add your first one to send tips, reminders{healthcare ? " and prescriptions" : ""}.</p>
          ) : (
            <div className="max-h-[65vh] space-y-1 overflow-y-auto">
              {filtered.map((r) => (
                <button key={r.id} onClick={() => select(r.id)} className={cn("hover:bg-muted flex w-full items-center gap-2 rounded-md px-2 py-2 text-left", selected === r.id && "bg-muted")}>
                  <span className="bg-primary/15 text-primary flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-semibold">
                    {r.name
                      .split(" ")
                      .map((p) => p[0])
                      .slice(0, 2)
                      .join("")}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{r.name}</span>
                    <span className="text-muted-foreground block truncate text-xs">{r.tags.join(", ") || r.phone || r.email || "—"}</span>
                  </span>
                  {!r.consentAt && <ShieldOff className="text-destructive size-3.5" aria-label="No consent" />}
                  {r.unread > 0 && <Badge className="h-5 px-1.5 text-[10px]">{r.unread}</Badge>}
                </button>
              ))}
            </div>
          )}
        </Card>

        {detail ? (
          <CustomerPanel
            key={detail.customer.id}
            detail={detail}
            healthcare={healthcare}
            businessName={businessName}
            initialTip={initialTip}
            lastShare={lastShare}
            onSent={afterSend}
            onChanged={async () => {
              await loadRows();
              if (selected) await loadDetail(selected);
            }}
            onDeleted={async () => {
              setSelected(null);
              setDetail(null);
              await loadRows();
            }}
          />
        ) : (
          <Card className="text-muted-foreground flex min-h-[360px] items-center justify-center p-8 text-sm">Select a {healthcare ? "patient" : "customer"}</Card>
        )}
      </div>

      <AddCustomerDialog
        open={adding}
        onOpenChange={setAdding}
        healthcare={healthcare}
        onCreated={async (c) => {
          await loadRows();
          select(c.id);
        }}
      />
      <AssistantSettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} businessName={businessName} />
      <BroadcastDialog open={broadcastOpen} onOpenChange={setBroadcastOpen} people={people} initialTip={initialTip} onSent={loadRows} />
    </div>
  );
}

/* ---------------------------------- customer panel ---------------------------------- */

function CustomerPanel({
  detail,
  healthcare,
  businessName,
  initialTip,
  lastShare,
  onSent,
  onChanged,
  onDeleted,
}: {
  detail: Detail;
  healthcare: boolean;
  businessName: string;
  initialTip?: string;
  lastShare: Share | null;
  onSent: (share?: Share) => Promise<void>;
  onChanged: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
  const { customer, messages } = detail;
  const endRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "nearest" });
  }, [messages.length]);

  const copy = async (text: string) => {
    await navigator.clipboard.writeText(text).catch(() => undefined);
    toast.success("Link copied");
  };

  const act = async (fn: () => Promise<unknown>, done: string) => {
    try {
      await fn();
      toast.success(done);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed");
    }
  };

  const waText = encodeURIComponent(`${businessName}: your private page with our messages and assistant\n${customer.portalUrl}`);
  const digits = customer.phone.replace(/\D/g, "");
  const wa = `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}?text=${waText}`;

  return (
    <div className="grid min-w-0 gap-4 xl:grid-cols-[1fr_380px]">
      <Card className="flex min-h-[520px] flex-col gap-0 p-0">
        <div className="flex flex-wrap items-start justify-between gap-2 border-b p-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="font-medium">{customer.name}</span>
              {customer.consentAt ? (
                <Badge variant="secondary" className="gap-1 text-[10px]">
                  <ShieldCheck className="size-3" /> Consent {new Date(customer.consentAt).toLocaleDateString()}
                </Badge>
              ) : (
                <Badge variant="destructive" className="text-[10px]">
                  No consent
                </Badge>
              )}
            </div>
            <p className="text-muted-foreground text-xs">{[customer.phone, customer.email].filter(Boolean).join(" · ") || "No contact details"}</p>
            {customer.notes && <p className="text-muted-foreground mt-1 max-w-md text-xs">Private note: {customer.notes}</p>}
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" variant="outline" className="gap-1" onClick={() => copy(customer.portalUrl)}>
              <Copy className="size-3.5" /> Copy link
            </Button>
            <Button size="sm" variant="outline" className="gap-1" asChild>
              <a href={wa} target="_blank" rel="noreferrer noopener">
                <MessageCircle className="size-3.5" /> WhatsApp
              </a>
            </Button>
            <Button size="sm" variant="ghost" title="New link (old one stops working)" onClick={() => act(() => api(`/api/customers/${customer.id}/rotate-link`, { method: "POST" }), "New link created")}>
              <RefreshCw className="size-3.5" />
            </Button>
            <Button
              size="sm"
              variant="ghost"
              title={customer.consentAt ? "Withdraw consent" : "Record consent"}
              onClick={() => act(() => api(`/api/customers/${customer.id}`, { method: "PATCH", body: JSON.stringify({ consent: !customer.consentAt }) }), customer.consentAt ? "Consent withdrawn" : "Consent recorded")}
            >
              {customer.consentAt ? <ShieldOff className="size-3.5" /> : <ShieldCheck className="size-3.5" />}
            </Button>
            <Button
              size="sm"
              variant="ghost"
              title="Delete (erases all their data)"
              onClick={async () => {
                if (!confirm(`Delete ${customer.name} and all their messages? This cannot be undone.`)) return;
                try {
                  await api(`/api/customers/${customer.id}`, { method: "DELETE" });
                  toast.success("Deleted");
                  await onDeleted();
                } catch (err) {
                  toast.error(err instanceof Error ? err.message : "Failed");
                }
              }}
            >
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto p-4" style={{ maxHeight: "60vh" }}>
          {messages.length === 0 && <p className="text-muted-foreground text-sm">Nothing sent yet. Send a tip, reminder{healthcare ? " or prescription" : ""} from the right.</p>}
          {messages.map((m) => (
            <MessageCard key={m.id} m={m} viewer="business" />
          ))}
          <div ref={endRef} />
        </div>
        {lastShare && (
          <div className="bg-muted/50 flex flex-wrap items-center gap-2 border-t p-3 text-xs">
            <Link2 className="size-3.5" /> Sent to their private page. Notify them:
            <a href={lastShare.whatsapp} target="_blank" rel="noreferrer noopener" className="text-primary font-medium hover:underline">
              WhatsApp
            </a>
            {lastShare.sms && (
              <a href={lastShare.sms} className="text-primary font-medium hover:underline">
                SMS
              </a>
            )}
            {lastShare.email && (
              <a href={lastShare.email} className="text-primary font-medium hover:underline">
                Email
              </a>
            )}
          </div>
        )}
      </Card>

      <Composer customer={customer} healthcare={healthcare} initialTip={initialTip} onSent={onSent} />
    </div>
  );
}

/* ---------------------------------- composer ---------------------------------- */

function Composer({ customer, healthcare, initialTip, onSent }: { customer: Customer; healthcare: boolean; initialTip?: string; onSent: (share?: Share) => Promise<void> }) {
  const [tab, setTab] = useState<string>(initialTip ? "tip" : healthcare ? "prescription" : "tip");
  const [topic, setTopic] = useState(initialTip ?? "");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [sending, setSending] = useState(false);
  const [rx, setRx] = useState({ doctorName: "", registrationNumber: "", diagnosis: "", advice: "", followUp: "", items: [emptyItem()] });

  const draft = async () => {
    setDrafting(true);
    try {
      const d = await api<{ title: string; body: string }>("/api/customers/tips", { method: "POST", body: JSON.stringify({ topic, customerId: customer.id, kind: tab === "reminder" ? "reminder" : "tip" }) });
      setTitle(d.title);
      setBody(d.body);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not draft");
    } finally {
      setDrafting(false);
    }
  };

  const send = async (payload: unknown) => {
    setSending(true);
    try {
      const r = await api<{ share: Share }>(`/api/customers/${customer.id}/messages`, { method: "POST", body: JSON.stringify(payload) });
      toast.success("Sent to their private page");
      setTitle("");
      setBody("");
      setTopic("");
      await onSent(r.share);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send");
    } finally {
      setSending(false);
    }
  };

  const setItem = (i: number, k: keyof PrescriptionItem, v: string) => setRx((p) => ({ ...p, items: p.items.map((it, n) => (n === i ? { ...it, [k]: v } : it)) }));
  const disabled = !customer.consentAt;

  return (
    <Card className="gap-3 p-4">
      <span className="text-sm font-medium">Send to {customer.name.split(" ")[0]}</span>
      {disabled && <p className="text-destructive text-xs">Record consent before sending messages.</p>}
      <Tabs value={tab} onValueChange={setTab} className="gap-3">
        <TabsList className="w-full">
          <TabsTrigger value="tip">Tip</TabsTrigger>
          <TabsTrigger value="reminder">Reminder</TabsTrigger>
          {healthcare && <TabsTrigger value="prescription">Prescription</TabsTrigger>}
          <TabsTrigger value="note">Note</TabsTrigger>
        </TabsList>

        {(["tip", "reminder", "note"] as const).map((kind) => (
          <TabsContent key={kind} value={kind} className="space-y-2.5">
            {kind !== "note" && (
              <div className="flex gap-2">
                <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder={kind === "tip" ? "e.g. What to eat in the morning" : "e.g. Follow-up visit on Friday 5 pm"} />
                <Button variant="outline" onClick={draft} disabled={drafting || topic.trim().length < 3} className="shrink-0 gap-1">
                  {drafting ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />} Draft
                </Button>
              </div>
            )}
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
            <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={7} placeholder={kind === "note" ? "Message" : "Draft with AI or write your own. Review before sending."} />
            {healthcare && kind === "tip" && <p className="text-muted-foreground text-[11px]">AI tips stay general (no diagnosis or medicines). You are responsible for what you send.</p>}
            <Button className="w-full gap-1.5" disabled={disabled || sending || title.trim().length < 2 || body.trim().length < 5} onClick={() => send({ kind, title, body })}>
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send {kind}
            </Button>
          </TabsContent>
        ))}

        {healthcare && (
          <TabsContent value="prescription" className="space-y-2.5">
            <div className="grid grid-cols-2 gap-2">
              <Input value={rx.doctorName} onChange={(e) => setRx({ ...rx, doctorName: e.target.value })} placeholder="Doctor's name" />
              <Input value={rx.registrationNumber} onChange={(e) => setRx({ ...rx, registrationNumber: e.target.value })} placeholder="Registration no." />
            </div>
            <Input value={rx.diagnosis} onChange={(e) => setRx({ ...rx, diagnosis: e.target.value })} placeholder="Diagnosis / provisional diagnosis" />
            {rx.items.map((it, i) => (
              <div key={i} className="space-y-1.5 rounded-md border p-2">
                <div className="flex gap-1.5">
                  <Input value={it.medicine} onChange={(e) => setItem(i, "medicine", e.target.value)} placeholder={`Medicine ${i + 1} (generic name)`} />
                  {rx.items.length > 1 && (
                    <Button size="icon" variant="ghost" onClick={() => setRx((p) => ({ ...p, items: p.items.filter((_, n) => n !== i) }))} aria-label="Remove">
                      <Trash2 className="size-3.5" />
                    </Button>
                  )}
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  <Input value={it.dose} onChange={(e) => setItem(i, "dose", e.target.value)} placeholder="Dose" />
                  <Input value={it.frequency} onChange={(e) => setItem(i, "frequency", e.target.value)} placeholder="When" />
                  <Input value={it.duration} onChange={(e) => setItem(i, "duration", e.target.value)} placeholder="For" />
                </div>
                <Input value={it.instructions} onChange={(e) => setItem(i, "instructions", e.target.value)} placeholder="Instructions (e.g. after food)" />
              </div>
            ))}
            <Button size="sm" variant="ghost" className="gap-1" onClick={() => setRx((p) => ({ ...p, items: [...p.items, emptyItem()] }))}>
              <Plus className="size-3.5" /> Add item
            </Button>
            <Textarea value={rx.advice} onChange={(e) => setRx({ ...rx, advice: e.target.value })} rows={2} placeholder="Advice (diet, rest, care)" />
            <Input value={rx.followUp} onChange={(e) => setRx({ ...rx, followUp: e.target.value })} placeholder="Follow-up (e.g. Review in 2 weeks)" />
            <p className="text-muted-foreground text-[11px]">Only a registered medical practitioner may issue a prescription. It is delivered to the patient&apos;s private page exactly as written; the assistant can explain it but never changes it.</p>
            <Button
              className="w-full gap-1.5"
              disabled={disabled || sending || rx.doctorName.trim().length < 3 || rx.registrationNumber.trim().length < 3 || !rx.items.some((i) => i.medicine.trim().length >= 2)}
              onClick={() =>
                send({
                  kind: "prescription",
                  title: rx.diagnosis ? `Your prescription: ${rx.diagnosis}`.slice(0, 140) : "Your prescription",
                  body: "Here is the plan we discussed. Ask the assistant or message us if anything is unclear.",
                  prescription: { ...rx, items: rx.items.filter((i) => i.medicine.trim().length >= 2) },
                })
              }
            >
              {sending ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />} Send prescription
            </Button>
          </TabsContent>
        )}
      </Tabs>
    </Card>
  );
}

/* ---------------------------------- dialogs ---------------------------------- */

function AddCustomerDialog({ open, onOpenChange, healthcare, onCreated }: { open: boolean; onOpenChange: (o: boolean) => void; healthcare: boolean; onCreated: (c: Customer) => Promise<void> }) {
  const [f, setF] = useState({ name: "", phone: "", email: "", notes: "", tags: "", consent: false });
  const [saving, setSaving] = useState(false);
  const submit = async () => {
    setSaving(true);
    try {
      const c = await api<Customer>("/api/customers", {
        method: "POST",
        body: JSON.stringify({ ...f, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean), consent: f.consent || undefined }),
      });
      toast.success(`${c.name} added`);
      setF({ name: "", phone: "", email: "", notes: "", tags: "", consent: false });
      onOpenChange(false);
      await onCreated(c);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not add");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add {healthcare ? "patient" : "customer"}</DialogTitle>
          <DialogDescription>They get a private link to read your messages and chat with your assistant.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Full name" />
          <div className="grid grid-cols-2 gap-2">
            <Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="WhatsApp number" />
            <Input value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="Email (optional)" />
          </div>
          <Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} rows={2} placeholder={healthcare ? "Private note (condition, preferences). Used to personalise tips." : "Private note (preferences)"} />
          <Input value={f.tags} onChange={(e) => setF({ ...f, tags: e.target.value })} placeholder="Tags, comma separated (e.g. diabetes, aligners)" />
          <label className="flex items-start gap-2 rounded-md border p-3 text-sm">
            <input type="checkbox" checked={f.consent} onChange={(e) => setF({ ...f, consent: e.target.checked })} className="mt-1" />
            <span>
              {f.name.split(" ")[0] || "They"} agreed to receive messages from us and for us to store these details to care for them.
              <span className="text-muted-foreground block text-xs">Required under the DPDP Act 2023. They can withdraw at any time.</span>
            </span>
          </label>
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={saving || f.name.trim().length < 2 || !f.consent}>
            {saving && <Loader2 className="size-4 animate-spin" />} Add
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AssistantSettingsDialog({ open, onOpenChange, businessName }: { open: boolean; onOpenChange: (o: boolean) => void; businessName: string }) {
  const [s, setS] = useState<AssistantSettings | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => {
    if (open) api<AssistantSettings>("/api/assistant/settings").then(setS).catch(() => undefined);
  }, [open]);
  const save = async () => {
    if (!s) return;
    setSaving(true);
    try {
      setS(await api<AssistantSettings>("/api/assistant/settings", { method: "PUT", body: JSON.stringify({ enabled: s.enabled, name: s.name, greeting: s.greeting, instructions: s.instructions }) }));
      toast.success("Assistant updated");
      onOpenChange(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Bot className="size-5" /> Customer assistant
          </DialogTitle>
          <DialogDescription>Answers your customers in their private page, using your business details and the messages you sent them.</DialogDescription>
        </DialogHeader>
        {!s ? (
          <Loader2 className="size-5 animate-spin" />
        ) : (
          <div className="space-y-3">
            <label className="flex items-center justify-between text-sm">
              Assistant on
              <Switch checked={s.enabled} onCheckedChange={(v) => setS({ ...s, enabled: v })} />
            </label>
            <div className="space-y-1">
              <Label>Name</Label>
              <Input value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} placeholder={`${businessName} Assistant`} />
            </div>
            <div className="space-y-1">
              <Label>Greeting</Label>
              <Textarea value={s.greeting} onChange={(e) => setS({ ...s, greeting: e.target.value })} rows={2} placeholder="Leave empty for a friendly default" />
            </div>
            <div className="space-y-1">
              <Label>Rules for the assistant</Label>
              <Textarea value={s.instructions} onChange={(e) => setS({ ...s, instructions: e.target.value })} rows={4} placeholder="Opening hours, phone number for urgent questions, topics to avoid, languages…" />
            </div>
          </div>
        )}
        <DialogFooter>
          <Button onClick={save} disabled={!s || saving}>
            {saving && <Loader2 className="size-4 animate-spin" />} Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function BroadcastDialog({ open, onOpenChange, people, initialTip, onSent }: { open: boolean; onOpenChange: (o: boolean) => void; people: string; initialTip?: string; onSent: () => Promise<void> }) {
  const [topic, setTopic] = useState(initialTip ?? "");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [tag, setTag] = useState("");
  const [busy, setBusy] = useState(false);
  const draft = async () => {
    setBusy(true);
    try {
      const d = await api<{ title: string; body: string }>("/api/customers/tips", { method: "POST", body: JSON.stringify({ topic }) });
      setTitle(d.title);
      setBody(d.body);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not draft");
    } finally {
      setBusy(false);
    }
  };
  const send = async () => {
    setBusy(true);
    try {
      const r = await api<{ sent: number; skippedNoConsent: number }>("/api/customers/broadcast", { method: "POST", body: JSON.stringify({ kind: "tip", title, body, ...(tag.trim() ? { tag: tag.trim() } : {}) }) });
      toast.success(`Sent to ${r.sent} ${people}${r.skippedNoConsent ? ` (${r.skippedNoConsent} skipped: no consent)` : ""}`);
      onOpenChange(false);
      await onSent();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not send");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Send a tip to all {people}</DialogTitle>
          <DialogDescription>Appears on each consented person&apos;s private page.</DialogDescription>
        </DialogHeader>
        <div className="space-y-2.5">
          <div className="flex gap-2">
            <Input value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="e.g. Staying hydrated in summer" />
            <Button variant="outline" onClick={draft} disabled={busy || topic.trim().length < 3} className="shrink-0 gap-1">
              <Sparkles className="size-3.5" /> Draft
            </Button>
          </div>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" />
          <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={6} placeholder="Message" />
          <Input value={tag} onChange={(e) => setTag(e.target.value)} placeholder="Only people tagged… (optional)" />
        </div>
        <DialogFooter>
          <Button onClick={send} disabled={busy || title.trim().length < 2 || body.trim().length < 5} className="gap-1.5">
            <Send className="size-4" /> Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
