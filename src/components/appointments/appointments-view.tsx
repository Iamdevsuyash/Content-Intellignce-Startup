"use client";

import { BellRing, CheckCircle2, Loader2, MessageCircle, Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { followUpText, whatsappLink, type AppointmentStats, type FollowUpDue } from "@/lib/appointments/service";
import { APPOINTMENT_STATUSES, type Appointment, type AppointmentStatus, type Customer } from "@/lib/types";
import { cn } from "@/lib/utils";

type Row = Appointment & { customer: { name: string; phone: string } };
type Data = { appointments: Row[]; stats: AppointmentStats; followUps: (FollowUpDue & { phone: string })[]; loadedAt: number };

const STATUS_TONE: Record<AppointmentStatus, string> = {
  booked: "text-sky-600",
  confirmed: "text-emerald-600",
  completed: "text-muted-foreground",
  "no-show": "text-rose-600",
  cancelled: "text-muted-foreground line-through",
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, { ...init, headers: { "content-type": "application/json", ...(init?.headers ?? {}) } });
  const json = (await res.json()) as { data?: T; error?: string };
  if (!res.ok || json.data === undefined) throw new Error(json.error ?? `Request failed (${res.status})`);
  return json.data;
}

const dayKey = (iso: string) => new Date(iso).toLocaleDateString("en-CA");
const dayLabel = (key: string) => {
  const today = new Date().toLocaleDateString("en-CA");
  const tomorrow = new Date(Date.now() + 86_400_000).toLocaleDateString("en-CA");
  if (key === today) return "Today";
  if (key === tomorrow) return "Tomorrow";
  return new Date(`${key}T00:00:00`).toLocaleDateString("en-IN", { weekday: "long", day: "numeric", month: "short" });
};

export function AppointmentsView({ businessName, clinic }: { businessName: string; clinic: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [adding, setAdding] = useState(false);
  const load = useCallback(() => api<Data>("/api/appointments").then((d) => setData({ ...d, loadedAt: Date.now() })), []);
  useEffect(() => {
    api<Data>("/api/appointments")
      .then((d) => setData({ ...d, loadedAt: Date.now() }))
      .catch((e) => toast.error(e instanceof Error ? e.message : "Could not load appointments"));
  }, []);

  const update = async (id: string, patch: Partial<Appointment>) => {
    try {
      await api(`/api/appointments/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    }
  };

  const remind = async (id: string) => {
    // Open the tab synchronously so the browser doesn't block it as a pop-up.
    const tab = window.open("about:blank", "_blank");
    try {
      const r = await api<{ whatsapp: string }>(`/api/appointments/${id}`, { method: "POST" });
      if (tab) tab.location.href = r.whatsapp;
      else window.location.href = r.whatsapp;
      await load();
    } catch (e) {
      tab?.close();
      toast.error(e instanceof Error ? e.message : "Could not prepare the reminder");
    }
  };

  if (!data)
    return (
      <div className="text-muted-foreground flex items-center gap-2 text-sm">
        <Loader2 className="size-4 animate-spin" /> Loading…
      </div>
    );

  const now = data.loadedAt;
  const startOfToday = new Date(now).setHours(0, 0, 0, 0);
  const upcoming = data.appointments.filter((a) => Date.parse(a.startsAt) >= startOfToday);
  const pastOpen = data.appointments.filter((a) => Date.parse(a.startsAt) < now - 60 * 60_000 && (a.status === "booked" || a.status === "confirmed"));
  const byDay = new Map<string, Row[]>();
  for (const a of upcoming) byDay.set(dayKey(a.startsAt), [...(byDay.get(dayKey(a.startsAt)) ?? []), a]);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Today" value={String(data.stats.today)} sub={`${data.stats.upcoming7d} in the next 7 days`} />
        <Tile label="No-show rate (30 days)" value={data.stats.noShowRate30d === null ? "—" : `${data.stats.noShowRate30d}%`} sub="Indian clinics average ~30%" warn={(data.stats.noShowRate30d ?? 0) >= 15} />
        <Tile label="Need a reminder" value={String(data.stats.needReminder)} sub="in the next 48 hours" warn={data.stats.needReminder > 0} />
        <Tile label="Follow-ups due" value={String(data.followUps.length)} sub="this week or overdue" warn={data.followUps.length > 0} />
      </div>

      <div className="grid gap-4 xl:grid-cols-[1fr_340px]">
        <div className="space-y-4">
          <Button onClick={() => setAdding(true)} className="gap-1.5">
            <Plus className="size-4" /> New appointment
          </Button>
          {pastOpen.length > 0 && (
            <Card className="gap-2 border-amber-500/40 p-4">
              <span className="text-sm font-medium">Did they come? Mark these to keep your no-show rate honest</span>
              {pastOpen.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    {a.customer.name} · {new Date(a.startsAt).toLocaleString("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })}
                  </span>
                  <span className="flex gap-1.5">
                    <Button size="sm" variant="outline" onClick={() => update(a.id, { status: "completed" })}>
                      Came
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => update(a.id, { status: "no-show" })}>
                      No-show
                    </Button>
                  </span>
                </div>
              ))}
            </Card>
          )}
          {byDay.size === 0 && <Card className="text-muted-foreground p-6 text-sm">No upcoming appointments.</Card>}
          {[...byDay.entries()].map(([key, rows]) => (
            <Card key={key} className="gap-0 p-0">
              <div className="border-b px-4 py-2.5 text-sm font-medium">{dayLabel(key)}</div>
              {rows.map((a) => (
                <div key={a.id} className="flex flex-wrap items-center gap-3 border-b px-4 py-3 last:border-b-0">
                  <span className="w-16 text-sm font-semibold">{new Date(a.startsAt).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-medium">{a.customer.name}</span>
                    <span className="text-muted-foreground block truncate text-xs">{a.service || "Appointment"}</span>
                  </span>
                  <Select value={a.status} onValueChange={(v) => update(a.id, { status: v as AppointmentStatus })}>
                    <SelectTrigger size="sm" className={cn("w-32 capitalize", STATUS_TONE[a.status])}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {APPOINTMENT_STATUSES.map((s) => (
                        <SelectItem key={s} value={s} className="capitalize">
                          {s}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {a.remindedAt ? (
                    <span className="text-muted-foreground flex items-center gap-1 text-xs">
                      <CheckCircle2 className="size-3.5 text-emerald-500" /> Reminded
                    </span>
                  ) : (
                    <Button size="sm" variant="outline" className="gap-1" disabled={!a.customer.phone || a.status === "cancelled"} onClick={() => remind(a.id)} title={a.customer.phone ? "" : "No phone number"}>
                      <BellRing className="size-3.5" /> Remind
                    </Button>
                  )}
                </div>
              ))}
            </Card>
          ))}
        </div>

        <Card className="h-fit gap-3 p-4">
          <span className="text-sm font-medium">Follow-ups due</span>
          {data.followUps.length === 0 ? (
            <p className="text-muted-foreground text-sm">Nobody is due. Set a follow-up date on an appointment and they appear here when it comes up.</p>
          ) : (
            data.followUps.map((f) => (
              <div key={`${f.customerId}-${f.dueOn}`} className="flex items-center justify-between gap-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{f.customerName}</span>
                  <span className={cn("block text-xs", f.overdue ? "text-rose-600" : "text-muted-foreground")}>
                    {f.overdue ? "Overdue · " : "Due "} {f.dueOn}
                    {f.service ? ` · after ${f.service}` : ""}
                  </span>
                </span>
                {f.phone && (
                  <Button size="sm" variant="outline" className="shrink-0 gap-1" asChild>
                    <a
                      href={whatsappLink(f.phone, followUpText(businessName, { name: f.customerName } as Customer, f))}
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      <MessageCircle className="size-3.5" /> Invite
                    </a>
                  </Button>
                )}
              </div>
            ))
          )}
          <p className="text-muted-foreground border-t pt-2 text-[11px]">A reminder the day before is the simplest way to cut no-shows. Only message people who gave consent.</p>
        </Card>
      </div>

      <AddAppointmentDialog open={adding} onOpenChange={setAdding} onCreated={load} clinic={clinic} />
    </div>
  );
}

function Tile({ label, value, sub, warn }: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <Card className="gap-1 p-4">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className={cn("text-2xl font-semibold", warn && "text-amber-600")}>{value}</span>
      <span className="text-muted-foreground text-xs">{sub}</span>
    </Card>
  );
}

function AddAppointmentDialog({ open, onOpenChange, onCreated, clinic }: { open: boolean; onOpenChange: (o: boolean) => void; onCreated: () => Promise<unknown>; clinic: boolean }) {
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [f, setF] = useState({ customerId: "", date: new Date().toLocaleDateString("en-CA"), time: "11:00", service: "", durationMin: "15", followUpOn: "" });
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) api<Customer[]>("/api/customers").then(setCustomers).catch(() => setCustomers([]));
  }, [open]);
  const submit = async () => {
    setBusy(true);
    try {
      await api("/api/appointments", {
        method: "POST",
        body: JSON.stringify({ customerId: f.customerId, startsAt: new Date(`${f.date}T${f.time}:00`).toISOString(), service: f.service, durationMin: Number(f.durationMin) || 15, followUpOn: f.followUpOn || null }),
      });
      toast.success("Appointment booked");
      onOpenChange(false);
      await onCreated();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not book");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>New appointment</DialogTitle>
          <DialogDescription>Pick a {clinic ? "patient" : "customer"} from your list (add new ones on the {clinic ? "Patients" : "Customers"} page).</DialogDescription>
        </DialogHeader>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 space-y-1">
            <Label className="text-xs">{clinic ? "Patient" : "Customer"}</Label>
            <Select value={f.customerId} onValueChange={(v) => setF({ ...f, customerId: v })}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Choose…" />
              </SelectTrigger>
              <SelectContent>
                {customers.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Date</Label>
            <Input type="date" value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Time</Label>
            <Input type="time" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Service</Label>
            <Input value={f.service} onChange={(e) => setF({ ...f, service: e.target.value })} placeholder={clinic ? "e.g. Root canal, sitting 2" : "e.g. Haircut"} />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Minutes</Label>
            <Input inputMode="numeric" value={f.durationMin} onChange={(e) => setF({ ...f, durationMin: e.target.value })} />
          </div>
          <div className="col-span-2 space-y-1">
            <Label className="text-xs">Follow-up due (optional)</Label>
            <Input type="date" value={f.followUpOn} onChange={(e) => setF({ ...f, followUpOn: e.target.value })} />
          </div>
        </div>
        <DialogFooter>
          <Button onClick={submit} disabled={busy || !f.customerId}>
            {busy && <Loader2 className="size-4 animate-spin" />} Book
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
