import { Bell, Bot, HeartPulse, Lightbulb, MessageCircle, Pill, StickyNote } from "lucide-react";
import { Markdown } from "@/components/strategist/markdown";
import type { CustomerMessage, CustomerMessageKind, PrescriptionData } from "@/lib/types";
import { cn } from "@/lib/utils";

const KIND: Record<CustomerMessageKind, { label: string; icon: typeof Pill; tone: string }> = {
  prescription: { label: "Prescription", icon: Pill, tone: "border-sky-500/40 bg-sky-500/5" },
  tip: { label: "Tip", icon: Lightbulb, tone: "border-emerald-500/40 bg-emerald-500/5" },
  reminder: { label: "Reminder", icon: Bell, tone: "border-amber-500/40 bg-amber-500/5" },
  note: { label: "Note", icon: StickyNote, tone: "border-violet-500/40 bg-violet-500/5" },
  chat: { label: "Message", icon: MessageCircle, tone: "" },
};

type Msg = Pick<CustomerMessage, "id" | "kind" | "sender" | "title" | "body" | "data" | "createdAt">;

export function PrescriptionView({ rx }: { rx: PrescriptionData }) {
  return (
    <div className="space-y-2 text-sm">
      {rx.diagnosis && (
        <p>
          <span className="text-muted-foreground">Diagnosis:</span> {rx.diagnosis}
        </p>
      )}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="text-muted-foreground">
            <tr>
              <th className="py-1 pr-2 font-medium">Medicine / item</th>
              <th className="py-1 pr-2 font-medium">Dose</th>
              <th className="py-1 pr-2 font-medium">When</th>
              <th className="py-1 font-medium">For</th>
            </tr>
          </thead>
          <tbody>
            {rx.items.map((i, n) => (
              <tr key={n} className="border-t align-top">
                <td className="py-1.5 pr-2">
                  <span className="font-medium">{i.medicine}</span>
                  {i.instructions && <span className="text-muted-foreground block">{i.instructions}</span>}
                </td>
                <td className="py-1.5 pr-2">{i.dose}</td>
                <td className="py-1.5 pr-2">{i.frequency}</td>
                <td className="py-1.5">{i.duration}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rx.advice && (
        <p>
          <span className="text-muted-foreground">Advice:</span> {rx.advice}
        </p>
      )}
      {rx.followUp && (
        <p>
          <span className="text-muted-foreground">Follow-up:</span> {rx.followUp}
        </p>
      )}
      <p className="text-muted-foreground border-t pt-2 text-xs">
        {rx.doctorName} · Reg. no. {rx.registrationNumber}
      </p>
    </div>
  );
}

/** One message in a customer thread. `viewer` decides which side is "mine". */
export function MessageCard({ m, viewer }: { m: Msg; viewer: "business" | "customer" }) {
  if (m.kind === "chat") {
    const mine = m.sender === viewer;
    return (
      <div className={cn("flex", mine ? "justify-end" : "justify-start")}>
        <div className={cn("max-w-[85%] rounded-2xl px-3 py-2 text-sm", mine ? "bg-primary text-primary-foreground" : "bg-muted")}>
          {m.sender === "assistant" && (
            <span className="text-muted-foreground mb-0.5 flex items-center gap-1 text-[10px] font-medium">
              <Bot className="size-3" /> Assistant
            </span>
          )}
          {m.sender === "assistant" ? <Markdown text={m.body} /> : <p className="whitespace-pre-wrap">{m.body}</p>}
          <span className="block pt-0.5 text-right text-[10px] opacity-60">{new Date(m.createdAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</span>
        </div>
      </div>
    );
  }
  const k = KIND[m.kind];
  const Icon = m.kind === "tip" && /eat|food|breakfast|diet/i.test(m.title) ? HeartPulse : k.icon;
  return (
    <div className={cn("space-y-2 rounded-xl border p-3", k.tone)}>
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-sm font-medium">
          <Icon className="size-4" /> {m.title || k.label}
        </span>
        <span className="text-muted-foreground shrink-0 text-[10px]">
          {k.label} · {new Date(m.createdAt).toLocaleDateString([], { dateStyle: "medium" })}
        </span>
      </div>
      {m.body && <p className="text-sm whitespace-pre-line">{m.body}</p>}
      {m.kind === "prescription" && <PrescriptionView rx={m.data as unknown as PrescriptionData} />}
    </div>
  );
}
