"use client";

import { useMemo, useState } from "react";
import { BellOff, BellRing, Pencil, Plus, Search, Trash2, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { useLocale, useT } from "@/lib/i18n/client";
import type { Locale, TFunction } from "@/lib/i18n";
import { formatWhen } from "@/lib/retention/messages";
import { formatPhone } from "@/lib/retention/phone";
import type { RetentionContact } from "@/lib/retention/types";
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
          <Search className="pointer-events-none absolute left-4 top-3 size-5 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("retention.searchPlaceholder")} className="rounded-full pl-11" aria-label={t("retention.searchLabel")} />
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
        <div className="hidden overflow-x-auto rounded-2xl border border-border md:block">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("retention.colName")}</TableHead>
                <TableHead>{t("retention.colWhatsapp")}</TableHead>
                <TableHead className="hidden md:table-cell">{t("retention.colTreatment")}</TableHead>
                <TableHead>{t("retention.colNext")}</TableHead>
                {!settings.readOnly && <TableHead className="text-right">{t("retention.colActions")}</TableHead>}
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
                  <TableCell className="whitespace-nowrap text-sm">{formatPhone(c.phone)}</TableCell>
                  <TableCell className="hidden text-sm md:table-cell">{c.treatment || "—"}</TableCell>
                  <TableCell className="text-sm">{nextUp(c, settings.timeZone, locale, t)}</TableCell>
                  {!settings.readOnly && (
                    <TableCell className="whitespace-nowrap text-right">
                      <Button variant="ghost" size="icon-sm" onClick={() => onEdit(c)} aria-label={t("retention.editLabel", { name: c.name })}>
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon-sm" onClick={() => toggleOptOut(c)} aria-label={c.optedOutAt ? t("retention.listAgainLabel", { name: c.name }) : t("retention.optOutLabel", { name: c.name })} title={c.optedOutAt ? t("retention.listAgain") : t("retention.optOut")}>
                        {c.optedOutAt ? <BellRing /> : <BellOff />}
                      </Button>
                      <Button variant="ghost" size="icon-sm" onClick={() => setDeleting(c)} aria-label={t("retention.deleteLabel", { name: c.name })}>
                        <Trash2 />
                      </Button>
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      {contacts.length > 0 && visible.length > 0 && (
        <ul className="space-y-3 md:hidden">
          {visible.map((c) => (
            <li key={c.id} className={`rounded-3xl border border-border bg-card p-4 ${c.optedOutAt ? "opacity-60" : ""}`}>
              <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-sm font-semibold text-accent-foreground" aria-hidden>
                  {c.name.split(" ").filter(Boolean).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}
                </span>
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="text-base font-semibold">{c.name}</div>
                  <div className="text-sm text-muted-foreground">{formatPhone(c.phone)}</div>
                  {c.treatment && <div className="text-sm">{c.treatment}</div>}
                  <div className="pt-1 text-sm text-muted-foreground">{nextUp(c, settings.timeZone, locale, t)}</div>
                  <div className="flex flex-wrap gap-1 pt-1">
                    {c.optedOutAt && <Badge variant="destructive">{t("retention.optedOut")}</Badge>}
                    {!c.optedOutAt && c.consent === "unknown" && <Badge variant="outline">{t("retention.consentUnknown")}</Badge>}
                  </div>
                </div>
              </div>
              {!settings.readOnly && (
                <div className="mt-3 flex justify-end gap-1 border-t border-border pt-3">
                  <Button variant="ghost" size="icon" onClick={() => onEdit(c)} aria-label={t("retention.editLabel", { name: c.name })}>
                    <Pencil />
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => toggleOptOut(c)} aria-label={c.optedOutAt ? t("retention.listAgainLabel", { name: c.name }) : t("retention.optOutLabel", { name: c.name })}>
                    {c.optedOutAt ? <BellRing /> : <BellOff />}
                  </Button>
                  <Button variant="ghost" size="icon" onClick={() => setDeleting(c)} aria-label={t("retention.deleteLabel", { name: c.name })}>
                    <Trash2 />
                  </Button>
                </div>
              )}
            </li>
          ))}
        </ul>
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
