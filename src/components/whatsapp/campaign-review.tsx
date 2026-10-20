"use client";

import { useEffect, useState } from "react";
import { Loader2, TriangleAlert } from "lucide-react";
import { toast } from "sonner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { fromLocalInput } from "@/lib/retention/dates";
import type { CampaignPreview } from "@/lib/whatsapp/campaigns";
import { formatMoney, waApi } from "./api";
import { MessagePreview } from "./message-preview";

interface ReviewProps {
  campaignId: string | null;
  title: string;
  timeZone: string;
  onOpenChange: (open: boolean) => void;
  onLaunched: () => Promise<void>;
  onEdit: () => void;
}

export function CampaignReview({ campaignId, title, timeZone, onOpenChange, onLaunched, onEdit }: ReviewProps) {
  return (
    <Dialog open={campaignId !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        {campaignId && <ReviewBody key={campaignId} campaignId={campaignId} title={title} timeZone={timeZone} onClose={() => onOpenChange(false)} onLaunched={onLaunched} onEdit={onEdit} />}
      </DialogContent>
    </Dialog>
  );
}

function ReviewBody({ campaignId, title, timeZone, onClose, onLaunched, onEdit }: { campaignId: string; title: string; timeZone: string; onClose: () => void; onLaunched: () => Promise<void>; onEdit: () => void }) {
  const [preview, setPreview] = useState<CampaignPreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<"now" | "schedule">("now");
  const [when, setWhen] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    waApi<CampaignPreview>("GET", `/campaigns/${campaignId}/preview`).then(
      (p) => live && setPreview(p),
      (e) => live && setError(e instanceof Error ? e.message : "Could not load the review"),
    );
    return () => {
      live = false;
    };
  }, [campaignId]);

  const at = mode === "schedule" && when ? fromLocalInput(when, timeZone) : null;
  const blocked = (preview?.blockers.length ?? 1) > 0;
  const ready = !blocked && confirmed && (mode === "now" || Boolean(at));

  const launch = async () => {
    setBusy(true);
    try {
      await waApi("POST", `/campaigns/${campaignId}/launch`, mode === "now" ? { mode: "now" } : { mode: "schedule", at: at!.toISOString() });
      toast.success(mode === "now" ? "Queued. Messages are sent in batches; follow progress in the results." : "Scheduled");
      await onLaunched();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not launch");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>Review: {title}</DialogTitle>
        <DialogDescription>Nothing has been sent. Check the message and the audience, then confirm.</DialogDescription>
      </DialogHeader>

      {error && (
        <Alert variant="destructive">
          <TriangleAlert />
          <AlertTitle>Could not load the review</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      {!preview && !error && (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Checking recipients…
        </p>
      )}

      {preview && (
        <div className="grid gap-6 md:grid-cols-[1fr_260px]">
          <div className="space-y-4">
            {preview.blockers.length > 0 && (
              <Alert variant="destructive">
                <TriangleAlert />
                <AlertTitle>Can’t be sent yet</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc space-y-0.5 pl-4">
                    {preview.blockers.map((b) => (
                      <li key={b}>{b}</li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            <dl className="grid grid-cols-2 gap-3 text-sm">
              <div className="rounded-md border border-border p-3">
                <dt className="text-xs text-muted-foreground">Will be sent to</dt>
                <dd className="text-2xl font-semibold tabular-nums">{preview.recipientCount}</dd>
                <dd className="text-[11px] text-muted-foreground">contact{preview.recipientCount === 1 ? "" : "s"} with recorded consent</dd>
              </div>
              <div className="rounded-md border border-border p-3">
                <dt className="text-xs text-muted-foreground">Estimated WhatsApp charges</dt>
                <dd className="text-2xl font-semibold tabular-nums">{preview.estimatedCost === null ? "—" : formatMoney(preview.estimatedCost, preview.currency)}</dd>
                <dd className="text-[11px] text-muted-foreground">{preview.estimatedCost === null ? "Pricing is not configured, so no estimate is shown." : "Estimate. Meta bills you directly, separately from your NexoraLabsAI plan."}</dd>
              </div>
            </dl>

            {preview.skipped.length > 0 && (
              <div className="text-xs text-muted-foreground">
                <div className="mb-1 font-medium text-foreground">Left out</div>
                <ul className="space-y-0.5">
                  {preview.skipped.map((s) => (
                    <li key={s.reason}>
                      {s.count} · {s.label}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">When</legend>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" checked={mode === "now"} onChange={() => setMode("now")} /> Send now
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" checked={mode === "schedule"} onChange={() => setMode("schedule")} /> Schedule
              </label>
              {mode === "schedule" && (
                <div className="pl-6">
                  <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Send at" />
                  <p className="mt-1 text-[11px] text-muted-foreground">In your workspace time zone ({timeZone}). Recipients are decided when it starts, so later opt-outs are respected.</p>
                </div>
              )}
            </fieldset>

            <label className="flex items-start gap-2 text-xs text-muted-foreground">
              <input type="checkbox" className="mt-0.5" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
              <span>I confirm these customers agreed to receive marketing messages from my business on WhatsApp.</span>
            </label>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-muted-foreground">{preview.sampleContactName ? `As ${preview.sampleContactName.split(" ")[0]} will see it` : "Message"}</div>
            <MessagePreview template={preview.template} body={preview.renderedBody} mediaUrl={preview.mediaUrl} />
            <p className="text-[11px] text-muted-foreground">Template “{preview.template.name}” ({preview.template.language}).</p>
          </div>
        </div>
      )}

      <DialogFooter>
        <Button variant="outline" onClick={onClose}>
          Close
        </Button>
        <Button variant="outline" onClick={onEdit}>
          Edit
        </Button>
        <Button onClick={launch} disabled={!ready || busy}>
          {busy && <Loader2 className="size-4 animate-spin" />}
          {mode === "now" ? `Send to ${preview?.recipientCount ?? 0}` : "Schedule"}
        </Button>
      </DialogFooter>
    </>
  );
}
