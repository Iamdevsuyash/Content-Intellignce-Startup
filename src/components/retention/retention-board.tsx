"use client";

import { useCallback, useState } from "react";
import { Info, Lock, Plus, Upload } from "lucide-react";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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

export function RetentionBoard({ initialContacts, initialDue, clinic, timeZone, defaultLanguage, lockedReason, apiProvider = null }: RetentionBoardProps) {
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
    <div className="space-y-6">
      {lockedReason && (
        <div className="inline-flex items-center gap-1.5 rounded-md bg-surface px-2 py-1 text-[11px] text-muted-foreground">
          <Lock className="size-3" /> {lockedReason}
        </div>
      )}

      <div className="flex gap-2 rounded-lg border border-border bg-surface/60 p-3 text-xs text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0 text-primary" />
        <p>
          Message only people who have visited you or agreed to hear from you, and keep to reminders and follow-ups. Avoid offers, discounts or claims about results — for doctors, advertising rules apply to
          anything promotional. Anyone who says stop: tap <b>Opt out</b> on the Patients tab and they are never listed again.
        </p>
      </div>

      <Tabs defaultValue={contacts.length === 0 ? "patients" : "today"}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <TabsList>
            <TabsTrigger value="today">Today{due.length > 0 && <span className="ml-1.5 rounded-full bg-primary/15 px-1.5 text-[10px] text-primary">{due.length}</span>}</TabsTrigger>
            <TabsTrigger value="patients">Patients <span className="ml-1.5 opacity-60">{contacts.length}</span></TabsTrigger>
          </TabsList>
          {!settings.readOnly && (
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => setImporting(true)}>
                <Upload className="size-4" /> Import CSV
              </Button>
              <Button size="sm" onClick={() => setEditing("new")}>
                <Plus className="size-4" /> Add patient
              </Button>
            </div>
          )}
        </div>
        <TabsContent value="today" className="mt-4">
          <SectionCard title="To message today" description="Tap Open in WhatsApp to send. You can edit the message first.">
            <TodayList due={due} settings={settings} onChanged={reload} hasContacts={contacts.length > 0} onAdd={() => setEditing("new")} onImport={() => setImporting(true)} />
          </SectionCard>
        </TabsContent>
        <TabsContent value="patients" className="mt-4">
          <SectionCard title="Your patients" description="Add people one by one or import your list from a spreadsheet (CSV).">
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

