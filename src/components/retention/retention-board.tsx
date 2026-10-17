"use client";

import { useCallback, useState } from "react";
import { Info, Lock, Plus, Upload } from "lucide-react";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useT } from "@/lib/i18n/client";
import type { DueItem, RetentionContact, RetentionLanguage } from "@/lib/retention/types";
import { retentionApi } from "./api";
import { ContactDialog } from "./contact-dialog";
import { ImportDialog } from "./import-dialog";
import { PatientsTable } from "./patients-table";
import { TodayList } from "./today-list";

export interface BoardSettings {
  clinic: string;
  timeZone: string;
  defaultLanguage: RetentionLanguage;
  readOnly: boolean;
  /** The WhatsApp API provider's name when sending through it is set up (opt-in), else null. */
  apiProvider: string | null;
}

interface RetentionBoardProps {
  initialContacts: RetentionContact[];
  initialDue: DueItem[];
  clinic: string;
  timeZone: string;
  defaultLanguage: RetentionLanguage;
  /** When set, edits are disabled and this explains why. */
  lockedReason?: string;
  /** Set when a WhatsApp API provider is configured; shows the opt-in "Send via API" button. */
  apiProvider?: string | null;
}

/** One number at a glance: how many are due, how many patients, how many have opted out. */
function StatTile({ label, value, highlight = false }: { label: string; value: number; highlight?: boolean }) {
  return (
    <div className={`rounded-3xl border p-4 sm:p-5 ${highlight ? "border-transparent bg-accent text-accent-foreground" : "border-border bg-card"}`}>
      <div className="text-3xl font-semibold tabular-nums tracking-tight sm:text-4xl">{value}</div>
      <div className={`mt-1 text-sm ${highlight ? "" : "text-muted-foreground"}`}>{label}</div>
    </div>
  );
}

export function RetentionBoard({ initialContacts, initialDue, clinic, timeZone, defaultLanguage, lockedReason, apiProvider = null }: RetentionBoardProps) {
  const t = useT();
  const [contacts, setContacts] = useState(initialContacts);
  const [due, setDue] = useState(initialDue);
  const [editing, setEditing] = useState<RetentionContact | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const settings: BoardSettings = { clinic, timeZone, defaultLanguage, readOnly: Boolean(lockedReason), apiProvider };

  /** Refetches both lists; every change goes through the API so the list rules stay on the server. */
  const reload = useCallback(async () => {
    const [nextContacts, nextDue] = await Promise.all([retentionApi<RetentionContact[]>("GET", "/contacts"), retentionApi<DueItem[]>("GET", "/due")]);
    setContacts(nextContacts);
    setDue(nextDue);
  }, []);

  return (
    <div className="space-y-8">
      {lockedReason && (
        <div className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-2 py-1 text-xs text-muted-foreground">
          <Lock className="size-3" /> {lockedReason}
        </div>
      )}

      <div className="flex gap-3 rounded-3xl border border-border bg-accent/50 p-5 text-sm leading-relaxed text-muted-foreground">
        <Info className="mt-0.5 size-5 shrink-0 text-primary" />
        <p>
          {t("retention.rulesLead")} <b>{t("retention.optOut")}</b> {t("retention.rulesTail")}
        </p>
      </div>

      <div className="grid grid-cols-3 gap-3 sm:gap-4">
        <StatTile label={t("retention.statDue")} value={due.length} highlight />
        <StatTile label={t("retention.statPatients")} value={contacts.length} />
        <StatTile label={t("retention.statOptedOut")} value={contacts.filter((c) => c.optedOutAt).length} />
      </div>

      <Tabs defaultValue={contacts.length === 0 ? "patients" : "today"}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList>
            <TabsTrigger value="today">{t("retention.tabToday")}{due.length > 0 && <span className="ml-2 rounded-full bg-primary/15 px-2 text-xs font-semibold text-primary">{due.length}</span>}</TabsTrigger>
            <TabsTrigger value="patients">{t("retention.tabPatients")} <span className="ml-1.5 opacity-60">{contacts.length}</span></TabsTrigger>
          </TabsList>
          {!settings.readOnly && (
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setImporting(true)}>
                <Upload className="size-4" /> {t("retention.importCsv")}
              </Button>
              <Button onClick={() => setEditing("new")}>
                <Plus className="size-4" /> {t("retention.addPatient")}
              </Button>
            </div>
          )}
        </div>
        <TabsContent value="today" className="mt-6">
          <SectionCard title={t("retention.todayTitle")} description={t("retention.todayDescription")}>
            <TodayList due={due} settings={settings} onChanged={reload} hasContacts={contacts.length > 0} onAdd={() => setEditing("new")} onImport={() => setImporting(true)} />
          </SectionCard>
        </TabsContent>
        <TabsContent value="patients" className="mt-6">
          <SectionCard title={t("retention.patientsTitle")} description={t("retention.patientsDescription")}>
            <PatientsTable contacts={contacts} settings={settings} onChanged={reload} onEdit={setEditing} onAdd={() => setEditing("new")} onImport={() => setImporting(true)} />
          </SectionCard>
        </TabsContent>
      </Tabs>

      <ContactDialog
        contact={editing === "new" ? null : editing}
        open={editing !== null}
        settings={settings}
        onOpenChange={(open) => !open && setEditing(null)}
        onSaved={async () => {
          setEditing(null);
          await reload();
        }}
      />
      <ImportDialog open={importing} onOpenChange={setImporting} onImported={reload} />
    </div>
  );
}

