"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import type { ConsentStatus, WaContact } from "@/lib/whatsapp/types";
import { waApi } from "./api";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

interface FormState {
  name: string;
  phone: string;
  source: string;
  tags: string;
  fields: string;
  consent: ConsentStatus;
  consentSource: string;
}

const fieldsToText = (m: Record<string, string>) => Object.entries(m).map(([k, v]) => `${k}: ${v}`).join("\n");
function textToFields(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split("\n")) {
    const i = line.indexOf(":");
    if (i > 0 && line.slice(i + 1).trim()) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  }
  return out;
}

function initial(c: WaContact | null): FormState {
  return { name: c?.name ?? "", phone: c?.phone ?? "", source: c?.source ?? "manual", tags: c?.tags.join(", ") ?? "", fields: c ? fieldsToText(c.metadata) : "", consent: c?.consentStatus ?? "unknown", consentSource: c?.consentSource ?? "" };
}

interface ContactDialogProps {
  contact: WaContact | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void>;
}

export function ContactDialog({ contact, open, onOpenChange, onSaved }: ContactDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {/* Mounted only while open, so each opening starts from the contact's stored values. */}
        <ContactForm contact={contact} onCancel={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

function ContactForm({ contact, onCancel, onSaved }: { contact: WaContact | null; onCancel: () => void; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState<FormState>(() => initial(contact));
  const [saving, setSaving] = useState(false);
  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));
  const changesConsent = !contact || contact.consentStatus !== form.consent;

  const save = async () => {
    const body = {
      name: form.name,
      phone: form.phone,
      source: form.source,
      tags: form.tags.split(",").map((t) => t.trim()).filter(Boolean),
      metadata: textToFields(form.fields),
      ...(changesConsent ? { consentStatus: form.consent, consentSource: form.consent === "opted_in" ? form.consentSource : "" } : {}),
    };
    setSaving(true);
    try {
      if (contact) await waApi("PATCH", `/contacts/${contact.id}`, body);
      else await waApi("POST", "/contacts", body);
      toast.success(contact ? "Contact updated" : "Contact added");
      await onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{contact ? "Edit contact" : "Add contact"}</DialogTitle>
        <DialogDescription>Only contacts who agreed to receive marketing messages on WhatsApp can be included in a campaign.</DialogDescription>
      </DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="wc-name">Name</Label>
          <Input id="wc-name" value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={120} autoFocus />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-phone">WhatsApp number</Label>
          <Input id="wc-phone" value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" placeholder="+91 98765 43210" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-source">Where this contact came from</Label>
          <Input id="wc-source" value={form.source} onChange={(e) => set("source", e.target.value)} maxLength={60} placeholder="in-store, website form…" />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-tags">Tags (comma separated)</Label>
          <Input id="wc-tags" value={form.tags} onChange={(e) => set("tags", e.target.value)} placeholder="vip, pune" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="wc-fields">Custom details (one per line, “name: value”)</Label>
          <Textarea id="wc-fields" value={form.fields} onChange={(e) => set("fields", e.target.value)} rows={3} placeholder={"city: Pune\nfavourite: Kaju katli"} />
          <p className="text-[11px] text-muted-foreground">These can fill template variables, for example the city.</p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="wc-consent">Marketing consent</Label>
          <select id="wc-consent" className={SELECT_CLASS} value={form.consent} onChange={(e) => set("consent", e.target.value as ConsentStatus)}>
            <option value="opted_in">Agreed to receive marketing</option>
            <option value="unknown">Not recorded (will not be messaged)</option>
            <option value="opted_out">Opted out (never message)</option>
          </select>
        </div>
        {form.consent === "opted_in" && (
          <div className="space-y-1.5">
            <Label htmlFor="wc-csrc">How they agreed</Label>
            <Input id="wc-csrc" value={form.consentSource} onChange={(e) => set("consentSource", e.target.value)} maxLength={120} placeholder="signup form, in-store, WhatsApp reply" />
          </div>
        )}
      </div>
      {contact?.consentAt && contact.consentStatus === "opted_in" && !changesConsent && <p className="text-[11px] text-muted-foreground">Consent recorded {new Date(contact.consentAt).toISOString().slice(0, 10)} via {contact.consentSource || "unknown source"}.</p>}
      <DialogFooter>
        <Button variant="outline" onClick={onCancel}>
          Cancel
        </Button>
        <Button onClick={save} disabled={saving || !form.name.trim() || !form.phone.trim() || (form.consent === "opted_in" && changesConsent && !form.consentSource.trim())}>
          {saving && <Loader2 className="size-4 animate-spin" />} {contact ? "Save" : "Add contact"}
        </Button>
      </DialogFooter>
    </>
  );
}
