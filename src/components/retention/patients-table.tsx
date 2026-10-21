"use client";

import { useMemo, useState } from "react";
import { BellOff, BellRing, MessageCircle, Pencil, Plus, Search, Trash2, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Locale, TFunction } from "@/lib/i18n";
import { buildMessage, formatWhen } from "@/lib/retention/messages";
import { formatPhone, whatsappUrl } from "@/lib/retention/phone";
import type { OutreachKind, RetentionContact } from "@/lib/retention/types";
import { retentionApi } from "./api";
import type { BoardSettings } from "./retention-board";

interface PatientsTableProps {
  contacts: RetentionContact[];
  settings: BoardSettings;
  onChanged: () => Promise<void>;
  onEdit: (contact: RetentionContact) => void;
  onAdd: () => void;
  onImport: () => void;
}

/** What the clinic is waiting on for this person, in one short line. */
function nextUp(c: RetentionContact, timeZone: string, locale: Locale, t: TFunction): string {
  if (c.appointmentAt && Date.parse(c.appointmentAt) > Date.now()) return t("retention.nextAppointment", { when: formatWhen(c.appointmentAt, locale, timeZone, true) });
  if (c.followUpOn) return t("retention.nextFollowUp", { when: formatWhen(new Date(`${c.followUpOn}T12:00:00Z`), locale, "UTC", false) });
  if (c.lastVisitOn && c.recallAfterDays) return t("retention.nextCheckIn", { n: c.recallAfterDays });
  return "—";
}

export function PatientsTable({ contacts, settings, onChanged, onEdit, onAdd, onImport }: PatientsTableProps) {
  const t = useT();
  const locale = useLocale();
  const [query, setQuery] = useState("");
  const [deleting, setDeleting] = useState<RetentionContact | null>(null);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return contacts;
    return contacts.filter((c) => c.name.toLowerCase().includes(q) || c.phone.includes(q.replace(/\D/g, "") || "\u0000") || c.treatment.toLowerCase().includes(q));
  }, [contacts, query]);

  /** Opens WhatsApp with a ready message for anyone on the list, due or not. Free: the owner sends it. */
  const message = async (c: RetentionContact) => {
    const kind: OutreachKind = c.appointmentAt && new Date(c.appointmentAt) > new Date() ? "appointment" : c.followUpOn ? "followup" : "recall";
    const text = buildMessage(kind, c, c.language, settings.clinic, settings.timeZone);
    window.open(whatsappUrl(c.phone, text), "_blank", "noopener,noreferrer");
    if (settings.readOnly) return;
    try {
      await retentionApi("POST", "/outreach", { contactId: c.id, kind, language: c.language, message: text });
      toast.success(t("retention.sentToast", { name: c.name }));
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("retention.couldNotRecord"));
    }
  };

  const toggleOptOut = async (c: RetentionContact) => {
    try {
      await retentionApi("PATCH", `/contacts/${c.id}`, { optedOut: !c.optedOutAt });
      toast.success(c.optedOutAt ? t("retention.listedAgainToast", { name: c.name }) : t("retention.optedOutToast", { name: c.name }));
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("retention.couldNotUpdate"));
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    try {
      await retentionApi("DELETE", `/contacts/${target.id}`);
      toast.success(t("retention.removedToast", { name: target.name }));
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("retention.couldNotDelete"));
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("retention.searchPlaceholder")} className="pl-8" aria-label={t("retention.searchLabel")} />
        </div>
      </div>

      {contacts.length === 0 ? (
        <EmptyState
          icon={Users}
          title={t("retention.noPatientsTitle")}
          description={t("retention.noPatientsBody")}
          action={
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
      ) : visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">{t("retention.noMatch", { query })}</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("retention.colName")}</TableHead>
                <TableHead>{t("retention.colWhatsapp")}</TableHead>
                <TableHead className="hidden md:table-cell">{t("retention.colTreatment")}</TableHead>
                <TableHead>{t("retention.colNext")}</TableHead>
                <TableHead className="text-right">{t("retention.colActions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((c) => (
                <TableRow key={c.id} className={c.optedOutAt ? "opacity-60" : undefined}>
                  <TableCell>
                    <div className="font-medium">{c.name}</div>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {c.optedOutAt && <Badge variant="destructive">{t("retention.optedOut")}</Badge>}
                      {!c.optedOutAt && c.consent === "unknown" && <Badge variant="outline">{t("retention.consentUnknown")}</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{formatPhone(c.phone)}</TableCell>
                  <TableCell className="hidden text-xs md:table-cell">{c.treatment || "—"}</TableCell>
                  <TableCell className="text-xs">{nextUp(c, settings.timeZone, locale, t)}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    {!c.optedOutAt && (
                      <Button variant="ghost" size="icon-sm" onClick={() => message(c)} aria-label={t("retention.messageLabel", { name: c.name })} title={t("retention.messageNow")}>
                        <MessageCircle />
                      </Button>
                    )}
                    {!settings.readOnly && (
                      <>
                      <Button variant="ghost" size="icon-sm" onClick={() => onEdit(c)} aria-label={t("retention.editLabel", { name: c.name })}>
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon-sm" onClick={() => toggleOptOut(c)} aria-label={c.optedOutAt ? t("retention.listAgainLabel", { name: c.name }) : t("retention.optOutLabel", { name: c.name })} title={c.optedOutAt ? t("retention.listAgain") : t("retention.optOut")}>
                        {c.optedOutAt ? <BellRing /> : <BellOff />}
                      </Button>
                      <Button variant="ghost" size="icon-sm" onClick={() => setDeleting(c)} aria-label={t("retention.deleteLabel", { name: c.name })}>
                        <Trash2 />
                      </Button>
                      </>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <Dialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("retention.removeTitle", { name: deleting?.name ?? "" })}</DialogTitle>
            <DialogDescription>{t("retention.removeBody")}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              {t("common.remove")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
