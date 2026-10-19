"use client";

import { useState } from "react";
import { Megaphone, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CampaignSummary } from "@/lib/whatsapp/overview";
import { formatDateTime, waApi } from "./api";
import { CampaignEditor } from "./campaign-editor";
import { CampaignResults, STATUS_LABEL } from "./campaign-results";
import { CampaignReview } from "./campaign-review";
import type { BoardContext } from "./whatsapp-board";

export function CampaignsPanel({ overview, timeZone, readOnly, reload, optedIn }: BoardContext & { optedIn: number }) {
  const { campaigns, templates, contacts, account, setup } = overview;
  const [editing, setEditing] = useState<CampaignSummary | "new" | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [viewing, setViewing] = useState<string | null>(null);

  const connected = account?.status === "connected";
  const approved = templates.filter((t) => t.status === "APPROVED").length;
  const missing = !connected ? "connect" : approved === 0 ? "template" : optedIn === 0 ? "contacts" : null;
  const reviewed = campaigns.find((c) => c.id === reviewing);

  const remove = async (c: CampaignSummary) => {
    try {
      await waApi("DELETE", `/campaigns/${c.id}`);
      toast.success("Draft deleted");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not delete");
    }
  };

  return (
    <SectionCard
      title="Campaigns"
      description="Send an approved template to customers who agreed to hear from you. Every send is reviewed first."
      actions={!readOnly && <Button size="sm" onClick={() => setEditing("new")} disabled={missing === "connect" || missing === "template"}><Plus className="size-4" /> New campaign</Button>}
    >
      {missing && (
        <div className="mb-4 rounded-lg border border-border bg-surface/60 p-3 text-xs text-muted-foreground">
          {missing === "connect" && <>Connect your WhatsApp Business account first (Connection tab). {setup.provider === null && "An administrator also needs to enable WhatsApp marketing for this deployment."}</>}
          {missing === "template" && <>You have no approved message templates. Create one in WhatsApp Manager, wait for Meta to approve it, then sync templates on the Connection tab.</>}
          {missing === "contacts" && <>No contact has agreed to marketing messages yet, so a campaign would have no recipients. Add contacts with recorded consent on the Contacts tab.</>}
        </div>
      )}

      {campaigns.length === 0 ? (
        <EmptyState icon={Megaphone} title="No campaigns yet" description="Create a campaign, preview exactly what customers will see, and choose to send now or schedule it." action={!readOnly && !missing && <Button onClick={() => setEditing("new")}><Plus className="size-4" /> New campaign</Button>} />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Campaign</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden md:table-cell">When</TableHead>
                <TableHead className="text-right">Selected</TableHead>
                <TableHead className="text-right">Delivered</TableHead>
                <TableHead className="hidden text-right sm:table-cell">Read</TableHead>
                <TableHead className="text-right">Failed</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {campaigns.map((c) => (
                <TableRow key={c.id}>
                  <TableCell>
                    <div className="font-medium">{c.title}</div>
                    <div className="text-xs text-muted-foreground">{c.templateName}</div>
                  </TableCell>
                  <TableCell>
                    <Badge variant={c.status === "completed" ? "default" : c.status === "paused" || c.status === "failed" ? "destructive" : "secondary"}>{STATUS_LABEL[c.status]}</Badge>
                  </TableCell>
                  <TableCell className="hidden whitespace-nowrap text-xs md:table-cell">{formatDateTime(c.status === "scheduled" ? c.scheduledFor : (c.launchedAt ?? c.createdAt), timeZone)}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.status === "draft" ? "—" : c.stats.selected}</TableCell>
                  <TableCell className="text-right tabular-nums">{c.status === "draft" ? "—" : c.stats.delivered}</TableCell>
                  <TableCell className="hidden text-right tabular-nums sm:table-cell">{c.status === "draft" ? "—" : c.stats.read}</TableCell>
                  <TableCell className={`text-right tabular-nums ${c.stats.failed ? "text-destructive" : ""}`}>{c.status === "draft" ? "—" : c.stats.failed}</TableCell>
                  <TableCell className="whitespace-nowrap text-right">
                    {c.status === "draft" ? (
                      !readOnly && (
                        <>
                          <Button variant="ghost" size="sm" onClick={() => setReviewing(c.id)}>
                            Review
                          </Button>
                          <Button variant="ghost" size="sm" onClick={() => setEditing(c)}>
                            Edit
                          </Button>
                          <Button variant="ghost" size="icon-sm" onClick={() => remove(c)} aria-label={`Delete ${c.title}`}>
                            <Trash2 />
                          </Button>
                        </>
                      )
                    ) : (
                      <Button variant="ghost" size="sm" onClick={() => setViewing(c.id)}>
                        Results
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <CampaignEditor
        campaign={editing === "new" ? null : editing}
        open={editing !== null}
        templates={templates}
        contacts={contacts}
        onOpenChange={(open) => !open && setEditing(null)}
        onSaved={async (id, review) => {
          setEditing(null);
          await reload();
          if (review) setReviewing(id);
        }}
      />
      <CampaignReview
        campaignId={reviewing}
        title={reviewed?.title ?? "Campaign"}
        timeZone={timeZone}
        onOpenChange={(open) => !open && setReviewing(null)}
        onEdit={() => {
          if (reviewed) setEditing(reviewed);
          setReviewing(null);
        }}
        onLaunched={async () => {
          const id = reviewing;
          setReviewing(null);
          await reload();
          if (id) setViewing(id);
        }}
      />
      <CampaignResults campaignId={viewing} timeZone={timeZone} readOnly={readOnly} mock={setup.provider === "mock"} onOpenChange={(open) => !open && setViewing(null)} onChanged={reload} />
    </SectionCard>
  );
}
