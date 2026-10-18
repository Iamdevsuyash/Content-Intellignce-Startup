"use client";

import { useMemo, useState } from "react";
import { BellOff, Pencil, Plus, Search, Trash2, Upload, Users } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPhone } from "@/lib/retention/phone";
import type { ConsentStatus, WaContact } from "@/lib/whatsapp/types";
import { formatDateTime, waApi } from "./api";
import { ContactDialog } from "./contact-dialog";
import { ImportDialog } from "./import-dialog";
import type { BoardContext } from "./whatsapp-board";

const SELECT_CLASS = "flex h-9 rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

function ConsentBadge({ c, timeZone }: { c: WaContact; timeZone: string }) {
  if (c.consentStatus === "opted_out") return <Badge variant="destructive">Opted out</Badge>;
  if (c.consentStatus === "unknown") return <Badge variant="outline">No consent recorded</Badge>;
  return (
    <span title={`Agreed ${formatDateTime(c.consentAt, timeZone)} · ${c.consentSource || "source not recorded"}`}>
      <Badge variant="default">Opted in</Badge>
    </span>
  );
}

export function ContactsPanel({ overview, timeZone, readOnly, reload }: BoardContext) {
  const { contacts } = overview;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | ConsentStatus>("all");
  const [editing, setEditing] = useState<WaContact | "new" | null>(null);
  const [importing, setImporting] = useState(false);
  const [deleting, setDeleting] = useState<WaContact | null>(null);

  const counts = useMemo(() => ({ opted_in: contacts.filter((c) => c.consentStatus === "opted_in").length, unknown: contacts.filter((c) => c.consentStatus === "unknown").length, opted_out: contacts.filter((c) => c.consentStatus === "opted_out").length }), [contacts]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, "");
    return contacts.filter((c) => (filter === "all" || c.consentStatus === filter) && (!q || c.name.toLowerCase().includes(q) || (digits && c.phone.includes(digits)) || c.tags.some((t) => t.includes(q))));
  }, [contacts, query, filter]);

  const optOut = async (c: WaContact) => {
    try {
      await waApi("PATCH", `/contacts/${c.id}`, { consentStatus: "opted_out" });
      toast.success(`${c.name} will not be messaged`);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not update");
    }
  };

  const remove = async () => {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    try {
      await waApi("DELETE", `/contacts/${target.id}`);
      toast.success(`${target.name} removed`);
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not remove");
    }
  };

  const actions = !readOnly && (
    <>
      <Button variant="outline" size="sm" onClick={() => setImporting(true)}>
        <Upload className="size-4" /> Import CSV
      </Button>
      <Button size="sm" onClick={() => setEditing("new")}>
        <Plus className="size-4" /> Add contact
      </Button>
    </>
  );

  return (
    <SectionCard title="Contacts" description={`${counts.opted_in} can receive marketing · ${counts.unknown} without recorded consent · ${counts.opted_out} opted out`} actions={actions}>
      <div className="space-y-4">
        {contacts.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
              <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search name, number or tag" className="pl-8" aria-label="Search contacts" />
            </div>
            <select className={SELECT_CLASS} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Filter by consent">
              <option value="all">All contacts</option>
              <option value="opted_in">Opted in</option>
              <option value="unknown">No consent recorded</option>
              <option value="opted_out">Opted out</option>
            </select>
          </div>
        )}

        {contacts.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No contacts yet"
            description="Add the customers who agreed to hear from you on WhatsApp, or import a list. Campaigns only go to contacts with recorded consent."
            action={!readOnly && <div className="flex gap-2"><Button onClick={() => setEditing("new")}><Plus className="size-4" /> Add contact</Button><Button variant="outline" onClick={() => setImporting(true)}><Upload className="size-4" /> Import CSV</Button></div>}
          />
        ) : visible.length === 0 ? (
          <p className="py-6 text-center text-sm text-muted-foreground">No contacts match.</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>WhatsApp</TableHead>
                  <TableHead>Consent</TableHead>
                  <TableHead className="hidden md:table-cell">Tags</TableHead>
                  <TableHead className="hidden lg:table-cell">Source</TableHead>
                  {!readOnly && <TableHead className="text-right">Actions</TableHead>}
                </TableRow>
              </TableHeader>
              <TableBody>
                {visible.map((c) => (
                  <TableRow key={c.id} className={c.consentStatus === "opted_out" ? "opacity-60" : undefined}>
                    <TableCell className="font-medium">{c.name}</TableCell>
                    <TableCell className="whitespace-nowrap text-xs">{formatPhone(c.phone)}</TableCell>
                    <TableCell>
                      <ConsentBadge c={c} timeZone={timeZone} />
                    </TableCell>
                    <TableCell className="hidden text-xs md:table-cell">{c.tags.length ? c.tags.join(", ") : "—"}</TableCell>
                    <TableCell className="hidden text-xs lg:table-cell">{c.source}</TableCell>
                    {!readOnly && (
                      <TableCell className="whitespace-nowrap text-right">
                        <Button variant="ghost" size="icon-sm" onClick={() => setEditing(c)} aria-label={`Edit ${c.name}`}>
                          <Pencil />
                        </Button>
                        {c.consentStatus !== "opted_out" && (
                          <Button variant="ghost" size="icon-sm" onClick={() => optOut(c)} aria-label={`Opt ${c.name} out`} title="Opt out: never message">
                            <BellOff />
                          </Button>
                        )}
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
      </div>

      <ContactDialog
        contact={editing === "new" ? null : editing}
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        onSaved={async () => {
          setEditing(null);
          await reload();
        }}
      />
      <ImportDialog open={importing} onOpenChange={setImporting} onImported={reload} />

      <Dialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove {deleting?.name}?</DialogTitle>
            <DialogDescription>Their record and message history are deleted. If they only want no more messages, use opt out instead so the choice is remembered.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={remove}>
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
