"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, Play, RotateCcw, Square } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatPhone } from "@/lib/retention/phone";
import type { CampaignStats, CampaignStatus, RecipientStatus, WaCampaign, WaRecipient, WaTemplate } from "@/lib/whatsapp/types";
import { formatDateTime, formatMoney, waApi } from "./api";

interface Detail {
  campaign: WaCampaign;
  template: WaTemplate | null;
  stats: CampaignStats;
  estimatedCost: number | null;
  actualCost: number | null;
  currency: string | null;
}
type Row = Omit<WaRecipient, "providerResponse"> & { contactName: string };

export const STATUS_LABEL: Record<CampaignStatus, string> = { draft: "Draft", scheduled: "Scheduled", queued: "Queued", sending: "Sending", paused: "Paused", completed: "Completed", cancelled: "Cancelled", failed: "Failed" };
const RECIPIENT_LABEL: Record<RecipientStatus, string> = { queued: "Waiting", sending: "Sending", submitted: "Submitted", sent: "Sent", delivered: "Delivered", read: "Read", failed: "Failed", skipped: "Skipped" };
const FILTERS: (RecipientStatus | "all")[] = ["all", "failed", "skipped", "delivered", "read", "submitted", "queued"];

const SELECT_CLASS = "flex h-8 rounded-md border border-input bg-background px-2 text-xs shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring";

interface ResultsProps {
  campaignId: string | null;
  timeZone: string;
  readOnly: boolean;
  mock: boolean;
  onOpenChange: (open: boolean) => void;
  onChanged: () => Promise<void>;
}

export function CampaignResults(props: ResultsProps) {
  return (
    <Dialog open={props.campaignId !== null} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl">{props.campaignId && <ResultsBody key={props.campaignId} {...props} campaignId={props.campaignId} />}</DialogContent>
    </Dialog>
  );
}

function ResultsBody({ campaignId, timeZone, readOnly, mock, onChanged }: Omit<ResultsProps, "campaignId" | "onOpenChange"> & { campaignId: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [filter, setFilter] = useState<RecipientStatus | "all">("failed");
  const [busy, setBusy] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(
    async (status: RecipientStatus | "all") => {
      try {
        const [d, r] = await Promise.all([waApi<Detail>("GET", `/campaigns/${campaignId}`), waApi<Row[]>("GET", `/campaigns/${campaignId}/recipients?limit=200${status === "all" ? "" : `&status=${status}`}`)]);
        setDetail(d);
        setRows(r);
        setLoadError(null);
      } catch (err) {
        setLoadError(err instanceof Error ? err.message : "Could not load results");
      }
    },
    [campaignId],
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads data from the server when the dialog opens or the filter changes
    void load(filter);
  }, [load, filter]);

  const active = detail && (detail.campaign.status === "queued" || detail.campaign.status === "sending");
  // While the page is open, keep a running campaign moving and the numbers fresh (the cron does the same server-side).
  useEffect(() => {
    if (!active || readOnly) return;
    const timer = setInterval(async () => {
      await waApi("POST", "/process").catch(() => undefined);
      await load(filter);
    }, 5000);
    return () => clearInterval(timer);
  }, [active, readOnly, load, filter]);

  const act = async (label: string, path: string, body?: unknown, success?: string) => {
    setBusy(label);
    try {
      await waApi("POST", path, body);
      if (success) toast.success(success);
      await load(filter);
      await onChanged();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(null);
    }
  };

  if (loadError && !detail) return <p className="text-sm text-destructive">{loadError}</p>;
  if (!detail) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" /> Loading results…
      </p>
    );
  }
  const { campaign, stats } = detail;
  const done = stats.selected === 0 ? 0 : Math.round(((stats.selected - stats.queued) / stats.selected) * 100);
  const canCancel = ["scheduled", "queued", "sending", "paused"].includes(campaign.status);

  return (
    <>
      <DialogHeader>
        <DialogTitle className="flex flex-wrap items-center gap-2">
          {campaign.title}
          <Badge variant={campaign.status === "completed" ? "default" : campaign.status === "paused" || campaign.status === "failed" ? "destructive" : "secondary"}>{STATUS_LABEL[campaign.status]}</Badge>
        </DialogTitle>
        <DialogDescription>
          Template {detail.template?.name ?? "(deleted)"} · Created {formatDateTime(campaign.createdAt, timeZone)}
          {campaign.scheduledFor && ` · Scheduled for ${formatDateTime(campaign.scheduledFor, timeZone)}`}
          {campaign.launchedAt && ` · Started ${formatDateTime(campaign.launchedAt, timeZone)}`}
          {campaign.completedAt && ` · Finished ${formatDateTime(campaign.completedAt, timeZone)}`}
        </DialogDescription>
      </DialogHeader>

      {campaign.status === "paused" && <p className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">Paused because of a problem with the WhatsApp account. Unsent messages are kept. Fix the connection, then resume.</p>}

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <Tile label="Selected" value={stats.selected} />
        <Tile label="Submitted" value={stats.submitted} hint="accepted by WhatsApp" />
        <Tile label="Delivered" value={stats.delivered} hint="reported by WhatsApp" />
        <Tile label="Read" value={stats.read} hint="when the customer allows it" />
        <Tile label="Failed" value={stats.failed} tone={stats.failed ? "bad" : undefined} />
        <Tile label="Skipped" value={stats.skipped} />
      </div>

      {stats.selected > 0 && (
        <div className="space-y-1">
          <Progress value={done} />
          <p className="text-[11px] text-muted-foreground">{stats.queued > 0 ? `${stats.queued} still waiting to be sent` : "Everything has been handled"}. “Delivered” and “Read” appear only when WhatsApp reports them.</p>
        </div>
      )}

      <dl className="grid gap-3 text-sm sm:grid-cols-2">
        <div>
          <dt className="text-xs text-muted-foreground">Estimated charges</dt>
          <dd className="font-medium">{formatMoney(detail.estimatedCost, detail.currency)}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Charges so far (billable messages reported by WhatsApp × your rate)</dt>
          <dd className="font-medium">{detail.actualCost === null ? "Not available: no rate is configured" : `${formatMoney(detail.actualCost, detail.currency)} (${stats.billable} billable)`}</dd>
        </div>
      </dl>

      {!readOnly && (
        <div className="flex flex-wrap gap-2">
          {(campaign.status === "queued" || campaign.status === "sending") && (
            <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => act("batch", "/process", undefined, "Sent the next batch")}>
              {busy === "batch" ? <Loader2 className="size-4 animate-spin" /> : <Play className="size-4" />} Send next batch
            </Button>
          )}
          {campaign.status === "paused" && (
            <Button size="sm" disabled={busy !== null} onClick={() => act("resume", `/campaigns/${campaignId}/resume`, undefined, "Resumed")}>
              <RotateCcw className="size-4" /> Resume
            </Button>
          )}
          {canCancel && (
            <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => act("cancel", `/campaigns/${campaignId}/cancel`, undefined, "Campaign cancelled")}>
              <Square className="size-4" /> Cancel campaign
            </Button>
          )}
          {mock && stats.submitted > 0 && stats.read < stats.submitted && (
            <>
              <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => act("sim-d", `/campaigns/${campaignId}/simulate`, { status: "delivered" }, "Simulated delivery")}>
                Test mode: simulate delivered
              </Button>
              <Button size="sm" variant="ghost" disabled={busy !== null} onClick={() => act("sim-r", `/campaigns/${campaignId}/simulate`, { status: "read" }, "Simulated read receipts")}>
                Test mode: simulate read
              </Button>
            </>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium">Recipients</h3>
          <select className={SELECT_CLASS} value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)} aria-label="Filter recipients">
            {FILTERS.map((f) => (
              <option key={f} value={f}>
                {f === "all" ? "All" : RECIPIENT_LABEL[f]}
              </option>
            ))}
          </select>
        </div>
        {rows.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">{filter === "failed" ? "No failed messages." : "Nothing in this view."}</p>
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Customer</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="hidden sm:table-cell">Time</TableHead>
                  <TableHead>Detail</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((r) => (
                  <TableRow key={r.id}>
                    <TableCell>
                      <div className="font-medium">{r.contactName}</div>
                      <div className="text-xs text-muted-foreground">{formatPhone(r.phone)}</div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={r.status === "failed" ? "destructive" : r.status === "delivered" || r.status === "read" ? "default" : "secondary"}>{RECIPIENT_LABEL[r.status]}</Badge>
                      {r.attempts > 1 && <div className="mt-0.5 text-[11px] text-muted-foreground">{r.attempts} attempts</div>}
                    </TableCell>
                    <TableCell className="hidden whitespace-nowrap text-xs sm:table-cell">{formatDateTime(r.readAt ?? r.deliveredAt ?? r.sentAt ?? r.submittedAt ?? r.failedAt, timeZone)}</TableCell>
                    <TableCell className="min-w-56 max-w-sm whitespace-normal break-words text-xs">
                      {r.error ? (
                        <>
                          {r.errorCode && <code className="mr-1 rounded bg-surface px-1">{r.errorCode}</code>}
                          {r.error}
                          {r.outcomeUnknown && <div className="mt-0.5 font-medium text-destructive">Outcome unknown: check WhatsApp before re-sending.</div>}
                        </>
                      ) : (
                        "—"
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
        {rows.length === 200 && <p className="text-[11px] text-muted-foreground">Showing the first 200.</p>}
      </div>
    </>
  );
}

function Tile({ label, value, hint, tone }: { label: string; value: number; hint?: string; tone?: "bad" }) {
  return (
    <div className="rounded-md border border-border p-2.5" title={hint}>
      <div className="text-[11px] text-muted-foreground">{label}</div>
      <div className={`text-xl font-semibold tabular-nums ${tone === "bad" ? "text-destructive" : ""}`}>{value}</div>
    </div>
  );
}
