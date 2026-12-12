"use client";

import { useState } from "react";
import { CheckCheck, MessageCircle, Plus, Send, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n/client";
import { localDate } from "@/lib/retention/dates";
import { buildMessage } from "@/lib/retention/messages";
import { formatPhone, whatsappUrl } from "@/lib/retention/phone";
import type { MessageKey, TFunction } from "@/lib/i18n";
import { RETENTION_LANGUAGES, type DueItem, type RetentionLanguage } from "@/lib/retention/types";
import { cn } from "@/lib/utils";
import { retentionApi } from "./api";
import type { BoardSettings } from "./retention-board";

const KIND_LABEL = { appointment: "retention.kindAppointment", followup: "retention.kindFollowup", recall: "retention.kindRecall", review: "retention.kindReview" } as const;
const LANGUAGE_LABEL: Record<RetentionLanguage, MessageKey> = { en: "common.english", hi: "common.hindi" };
const PROVIDER_LABEL: Record<string, string> = { twilio: "Twilio WhatsApp", mock: "test mode, nothing is really sent" };

/** The reason a person is listed, worded in the interface language. */
function reasonText(item: DueItem, t: TFunction): string {
  switch (item.reasonCode) {
    case "appointmentToday":
      return t("retention.reasonAppointmentToday");
    case "appointmentTomorrow":
      return t("retention.reasonAppointmentTomorrow");
    case "followupToday":
      return t("retention.reasonFollowupToday");
    case "followupOverdue":
      return item.reasonDays === 1 ? t("retention.reasonFollowupOverdueOne") : t("retention.reasonFollowupOverdue", { n: item.reasonDays });
    case "recallSince":
      return t("retention.reasonRecallSince", { n: item.reasonDays });
    case "reviewAfterVisit":
      return item.reasonDays === 0 ? t("retention.reasonReviewToday") : item.reasonDays === 1 ? t("retention.reasonReviewYesterday") : t("retention.reasonReviewSince", { n: item.reasonDays });
  }
}

interface TodayListProps {
  due: DueItem[];
  settings: BoardSettings;
  hasContacts: boolean;
  onChanged: () => Promise<void>;
  onAdd: () => void;
  onImport: () => void;
}

export function TodayList({ due, settings, hasContacts, onChanged, onAdd, onImport }: TodayListProps) {
  const t = useT();
  if (due.length === 0) {
    return (
      <EmptyState
        icon={hasContacts ? CheckCheck : Users}
        title={hasContacts ? t("retention.nobodyTitle") : t("retention.startTitle")}
        description={hasContacts ? t("retention.nobodyBody") : t("retention.startBody")}
        action={
          !hasContacts &&
          !settings.readOnly && (
            <div className="flex gap-2">
              <Button onClick={onAdd}>
                <Plus className="size-4" /> {t("retention.addPatient")}
              </Button>
              <Button variant="outline" onClick={onImport}>
                <Upload className="size-4" /> {t("retention.importCsv")}
              </Button>
            </div>
          )
        }
      />
    );
  }
  return (
    <div className="space-y-3">
      {due.map((item) => (
        <DueCard key={`${item.contact.id}:${item.kind}`} item={item} settings={settings} onChanged={onChanged} />
      ))}
    </div>
  );
}

function DueCard({ item, settings, onChanged }: { item: DueItem; settings: BoardSettings; onChanged: () => Promise<void> }) {
  const t = useT();
  const { contact, kind } = item;
  const [language, setLanguage] = useState<RetentionLanguage>(contact.language);
  const [message, setMessage] = useState(item.message);
  const [busy, setBusy] = useState(false);

  const changeLanguage = (next: RetentionLanguage) => {
    setLanguage(next);
    setMessage(buildMessage(kind, contact, next, settings.clinic, settings.timeZone, settings.reviewUrl));
  };

  /** Opens WhatsApp first (a popup must come straight from the tap), then records the send. */
  const send = async () => {
    window.open(whatsappUrl(contact.phone, message), "_blank", "noopener,noreferrer");
    if (settings.readOnly) return;
    setBusy(true);
    try {
      await retentionApi("POST", "/outreach", { contactId: contact.id, kind, language, message });
      toast.success(t("retention.sentToast", { name: contact.name }));
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("retention.couldNotRecord"));
      setBusy(false);
    }
  };

  /** Opt-in: the server sends through the WhatsApp Business API after checking consent, opt-out, cooldown and compliance. */
  const sendViaApi = async () => {
    if (!window.confirm(`Send this message to ${contact.name} automatically through ${PROVIDER_LABEL[settings.apiProvider ?? ""] ?? "the WhatsApp API"}?\n\nIt goes out straight away from your business WhatsApp number.`)) return;
    setBusy(true);
    try {
      await retentionApi("POST", "/send", { contactId: contact.id, kind, language, message });
      toast.success(`Sent to ${contact.name}. They leave this list for now.`);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't send the message");
    }
    // The attempt is logged either way; refresh so the list matches the server.
    try {
      await onChanged();
    } finally {
      setBusy(false);
    }
  };

  const markDone = async () => {
    setBusy(true);
    try {
      await retentionApi("PATCH", `/contacts/${contact.id}`, { followUpOn: null, lastVisitOn: localDate(new Date(), settings.timeZone) });
      toast.success(t("retention.doneToast", { name: contact.name }));
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("retention.couldNotUpdateFollowUp"));
      setBusy(false);
    }
  };

  return (
    <div className="rounded-lg border border-border p-3 sm:p-4">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-sm font-medium">{contact.name}</span>
        <span className="text-xs text-muted-foreground">{formatPhone(contact.phone)}</span>
        <Badge variant={kind === "followup" && item.overdueDays > 0 ? "destructive" : "secondary"}>{t(KIND_LABEL[kind])}</Badge>
        {contact.consent === "unknown" && <Badge variant="outline">{t("retention.consentUnknown")}</Badge>}
        <span className="text-xs text-muted-foreground sm:ml-auto">
          {reasonText(item, t)}
          {contact.treatment ? ` · ${contact.treatment}` : ""}
        </span>
      </div>

      <div className="mt-3 flex gap-1.5">
        {RETENTION_LANGUAGES.map((l) => (
          <button
            key={l}
            type="button"
            onClick={() => changeLanguage(l)}
            className={cn(
              "rounded-full border px-2.5 py-0.5 text-xs transition-colors",
              language === l ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {t(LANGUAGE_LABEL[l])}
          </button>
        ))}
      </div>
      <Textarea value={message} onChange={(e) => setMessage(e.target.value)} rows={4} className="mt-2 text-sm" aria-label={t("retention.messageTo", { name: contact.name })} />

      {settings.apiProvider && !settings.readOnly && (
        <p className="mt-2 text-[11px] text-muted-foreground">
          <b>Send via API</b> is optional and automatic ({PROVIDER_LABEL[settings.apiProvider] ?? settings.apiProvider}): only for people who agreed to hear from you. If a message template is set up it is sent as written
          there, so edits above may not apply.
        </p>
      )}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={send} disabled={busy || !message.trim()}>
          <MessageCircle className="size-4" /> {t("retention.openWhatsapp")}
        </Button>
        {settings.apiProvider && !settings.readOnly && (
          <Button
            size="sm"
            variant="outline"
            onClick={sendViaApi}
            disabled={busy || !message.trim() || contact.consent !== "confirmed"}
            title={contact.consent === "confirmed" ? "Sends automatically through the WhatsApp Business API" : "Record this person's consent on the Patients tab to send through the API"}
          >
            <Send className="size-4" /> Send via API
          </Button>
        )}
        {kind === "followup" && !settings.readOnly && (
          <Button size="sm" variant="outline" onClick={markDone} disabled={busy}>
            <CheckCheck className="size-4" /> {t("retention.markDone")}
          </Button>
        )}
      </div>
    </div>
  );
}
