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
function nextUp(c: RetentionContact, timeZone: string): string {
  if (c.appointmentAt && Date.parse(c.appointmentAt) > Date.now()) return `Appointment ${formatWhen(c.appointmentAt, "en", timeZone, true)}`;
  if (c.followUpOn) return `Follow-up ${formatWhen(new Date(`${c.followUpOn}T12:00:00Z`), "en", "UTC", false)}`;
  if (c.lastVisitOn && c.recallAfterDays) return `Check-in after ${c.recallAfterDays} days`;
  return "—";
}

export function PatientsTable({ contacts, settings, onChanged, onEdit, onAdd, onImport }: PatientsTableProps) {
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
      toast.success(c.optedOutAt ? `${c.name} will be listed again` : `${c.name} opted out — they will not be listed`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't update");
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    try {
      await retentionApi("DELETE", `/contacts/${target.id}`);
      toast.success(`${target.name} removed`);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't delete");
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-48 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, number or treatment" className="pl-8" aria-label="Search patients" />
        </div>
      </div>

      {contacts.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No patients yet"
          description="Add a patient, or import a spreadsheet exported as CSV. Only a name and a WhatsApp number are required."
          action={
            !settings.readOnly && (
              <div className="flex gap-2">
                <Button onClick={onAdd}>
                  <Plus className="size-4" /> Add patient
                </Button>
                <Button variant="outline" onClick={onImport}>
                  <Upload className="size-4" /> Import CSV
                </Button>
              </div>
            )
          }
        />
      ) : visible.length === 0 ? (
        <p className="py-6 text-center text-sm text-muted-foreground">No one matches “{query}”.</p>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>WhatsApp</TableHead>
                <TableHead className="hidden md:table-cell">Treatment</TableHead>
                <TableHead>Next</TableHead>
                {!settings.readOnly && <TableHead className="text-right">Actions</TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {visible.map((c) => (
                <TableRow key={c.id} className={c.optedOutAt ? "opacity-60" : undefined}>
                  <TableCell>
                    <div className="font-medium">{c.name}</div>
                    <div className="mt-0.5 flex flex-wrap gap-1">
                      {c.optedOutAt && <Badge variant="destructive">Opted out</Badge>}
                      {!c.optedOutAt && c.consent === "unknown" && <Badge variant="outline">Consent not recorded</Badge>}
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-xs">{formatPhone(c.phone)}</TableCell>
                  <TableCell className="hidden text-xs md:table-cell">{c.treatment || "—"}</TableCell>
                  <TableCell className="text-xs">{nextUp(c, settings.timeZone)}</TableCell>
                  {!settings.readOnly && (
                    <TableCell className="whitespace-nowrap text-right">
                      <Button variant="ghost" size="icon-sm" onClick={() => onEdit(c)} aria-label={`Edit ${c.name}`}>
                        <Pencil />
                      </Button>
                      <Button variant="ghost" size="icon-sm" onClick={() => toggleOptOut(c)} aria-label={c.optedOutAt ? `List ${c.name} again` : `Opt out ${c.name}`} title={c.optedOutAt ? "List again" : "Opt out"}>
                        {c.optedOutAt ? <BellRing /> : <BellOff />}
                      </Button>
                      <Button variant="ghost" size="icon-sm" onClick={() => setDeleting(c)} aria-label={`Delete ${c.name}`}>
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

      <Dialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove {deleting?.name}?</DialogTitle>
            <DialogDescription>Their details and message history are deleted. To keep them but stop messages, use Opt out instead.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
