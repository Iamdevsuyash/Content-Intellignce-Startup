"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import type { MessageKey } from "@/lib/i18n";
import { fromLocalInput, toLocalInput } from "@/lib/retention/dates";
import { RETENTION_LANGUAGES, type RetentionContact, type RetentionLanguage } from "@/lib/retention/types";
import { retentionApi } from "./api";
import type { BoardSettings } from "./retention-board";

const SELECT_CLASS =
  "flex h-11 w-full rounded-xl border border-input bg-background px-4 py-1 text-[15px] shadow-sm transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60";
const LANGUAGE_LABEL: Record<RetentionLanguage, MessageKey> = { en: "common.english", hi: "common.hindi" };

interface FormState {
  name: string;
  phone: string;
  language: RetentionLanguage;
  treatment: string;
  lastVisitOn: string;
  recallAfterDays: string;
  followUpOn: string;
  appointmentAt: string;
  consent: boolean;
}

function initialState(contact: RetentionContact | null, settings: BoardSettings): FormState {
  return {
    name: contact?.name ?? "",
    phone: contact?.phone ?? "",
    language: contact?.language ?? settings.defaultLanguage,
    treatment: contact?.treatment ?? "",
    lastVisitOn: contact?.lastVisitOn ?? "",
    recallAfterDays: contact?.recallAfterDays ? String(contact.recallAfterDays) : "",
    followUpOn: contact?.followUpOn ?? "",
    appointmentAt: contact?.appointmentAt ? toLocalInput(contact.appointmentAt, settings.timeZone) : "",
    consent: contact?.consent === "confirmed",
  };
}

interface ContactDialogProps {
  /** The contact being edited, or null to add a new one. */
  contact: RetentionContact | null;
  open: boolean;
  settings: BoardSettings;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void>;
}

export function ContactDialog({ contact, open, settings, onOpenChange, onSaved }: ContactDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        {/* Mounted only while open, so each opening starts from the contact's stored values. */}
        <ContactForm contact={contact} settings={settings} onCancel={() => onOpenChange(false)} onSaved={onSaved} />
      </DialogContent>
    </Dialog>
  );
}

interface ContactFormProps {
  contact: RetentionContact | null;
  settings: BoardSettings;
  onCancel: () => void;
  onSaved: () => Promise<void>;
}

function ContactForm({ contact, settings, onCancel, onSaved }: ContactFormProps) {
  const t = useT();
  const [form, setForm] = useState<FormState>(() => initialState(contact, settings));
  const [saving, setSaving] = useState(false);

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => setForm((f) => ({ ...f, [key]: value }));

  const save = async () => {
    const appointment = form.appointmentAt ? fromLocalInput(form.appointmentAt, settings.timeZone) : null;
    if (form.appointmentAt && !appointment) return toast.error(t("retention.contact.appointmentInvalid"));
    const body = {
      name: form.name,
      phone: form.phone,
      language: form.language,
      treatment: form.treatment,
      lastVisitOn: form.lastVisitOn || null,
      recallAfterDays: form.recallAfterDays ? Number(form.recallAfterDays) : null,
      followUpOn: form.followUpOn || null,
      appointmentAt: appointment?.toISOString() ?? null,
      consent: form.consent ? "confirmed" : "unknown",
    };
    setSaving(true);
    try {
      if (contact) await retentionApi("PATCH", `/contacts/${contact.id}`, body);
      else await retentionApi("POST", "/contacts", body);
      toast.success(contact ? t("retention.contact.updated") : t("retention.contact.added"));
      await onSaved();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("retention.contact.couldNotSave"));
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
    <DialogHeader>
      <DialogTitle>{contact ? t("retention.contact.titleEdit") : t("retention.contact.titleAdd")}</DialogTitle>
      <DialogDescription>{t("retention.contact.description")}</DialogDescription>
    </DialogHeader>

    <div className="grid gap-4 sm:grid-cols-2">
      <div className="space-y-1.5">
        <Label htmlFor="rc-name">{t("retention.contact.name")}</Label>
        <Input id="rc-name" value={form.name} onChange={(e) => set("name", e.target.value)} maxLength={80} autoFocus />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rc-phone">{t("retention.contact.phone")}</Label>
        <Input id="rc-phone" value={form.phone} onChange={(e) => set("phone", e.target.value)} inputMode="tel" placeholder={t("onboarding.contact.phonePlaceholder")} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rc-language">{t("retention.contact.language")}</Label>
        <select id="rc-language" className={SELECT_CLASS} value={form.language} onChange={(e) => set("language", e.target.value as RetentionLanguage)}>
          {RETENTION_LANGUAGES.map((l) => (
            <option key={l} value={l}>
              {t(LANGUAGE_LABEL[l])}
            </option>
          ))}
        </select>
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rc-treatment">{t("retention.contact.treatment")}</Label>
        <Input id="rc-treatment" value={form.treatment} onChange={(e) => set("treatment", e.target.value)} maxLength={80} placeholder={t("retention.contact.treatmentPlaceholder")} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rc-appt">{t("retention.contact.appointment")}</Label>
        <Input id="rc-appt" type="datetime-local" value={form.appointmentAt} onChange={(e) => set("appointmentAt", e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rc-follow">{t("retention.contact.followUp")}</Label>
        <Input id="rc-follow" type="date" value={form.followUpOn} onChange={(e) => set("followUpOn", e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rc-last">{t("retention.contact.lastVisit")}</Label>
        <Input id="rc-last" type="date" value={form.lastVisitOn} onChange={(e) => set("lastVisitOn", e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="rc-recall">{t("retention.contact.recall")}</Label>
        <Input id="rc-recall" type="number" min={1} max={730} value={form.recallAfterDays} onChange={(e) => set("recallAfterDays", e.target.value)} placeholder={t("retention.contact.recallPlaceholder")} />
      </div>
    </div>

    <label className="flex items-start gap-3 text-sm text-muted-foreground">
      <input type="checkbox" className="mt-0.5 size-5 accent-[var(--primary)]" checked={form.consent} onChange={(e) => set("consent", e.target.checked)} />
      <span>{t("retention.contact.consent")}</span>
    </label>

    <DialogFooter>
      <Button variant="outline" onClick={onCancel}>
        {t("common.cancel")}
      </Button>
      <Button onClick={save} disabled={saving || !form.name.trim() || !form.phone.trim()}>
        {saving && <Loader2 className="size-4 animate-spin" />} {contact ? t("common.save") : t("retention.addPatient")}
      </Button>
    </DialogFooter>
    </>
  );
}
