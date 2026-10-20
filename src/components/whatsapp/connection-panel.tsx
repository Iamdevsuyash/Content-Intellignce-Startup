"use client";

import { useState, useSyncExternalStore } from "react";
import { CheckCircle2, Loader2, RefreshCw, TriangleAlert, Unplug } from "lucide-react";
import { toast } from "sonner";
import { SectionCard } from "@/components/shared/section-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { ConnectResult } from "@/lib/whatsapp/connection";
import { formatDateTime, waApi } from "./api";
import type { BoardContext } from "./whatsapp-board";

export function ConnectionPanel({ overview, timeZone, readOnly, reload }: BoardContext) {
  const { account, setup, templates } = overview;
  const [form, setForm] = useState({ wabaId: "", phoneNumberId: "", accessToken: "" });
  const [busy, setBusy] = useState<"connect" | "sync" | "disconnect" | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  // The page address, known only in the browser; empty during the server render.
  const origin = useSyncExternalStore(
    () => () => undefined,
    () => window.location.origin,
    () => "",
  );

  const needsForm = !account || account.status !== "connected";
  const approved = templates.filter((t) => t.status === "APPROVED").length;

  const connect = async () => {
    setBusy("connect");
    try {
      const result = await waApi<ConnectResult>("POST", "/account", form);
      setForm({ wabaId: "", phoneNumberId: "", accessToken: "" });
      toast.success(`Connected ${result.account.verifiedName || result.account.displayPhone || "WhatsApp account"}`);
      for (const w of result.warnings) toast.warning(w, { duration: 10_000 });
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not connect");
    } finally {
      setBusy(null);
    }
  };

  const sync = async () => {
    setBusy("sync");
    try {
      await waApi("POST", "/templates/sync");
      toast.success("Templates updated from WhatsApp");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not sync templates");
      await reload();
    } finally {
      setBusy(null);
    }
  };

  const disconnect = async () => {
    setConfirmDisconnect(false);
    setBusy("disconnect");
    try {
      await waApi("DELETE", "/account");
      toast.success("WhatsApp account disconnected");
      await reload();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not disconnect");
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <SectionCard
        title="WhatsApp Business account"
        description="NexoraLabsAI sends through Meta's official WhatsApp Business Platform. Your messages go from your own number and Meta bills you directly for them."
        actions={account && <Badge variant={account.status === "connected" ? "default" : "destructive"}>{account.status === "connected" ? "Connected" : "Needs reconnecting"}</Badge>}
      >
        {account && account.status === "connected" && (
          <div className="space-y-4">
            <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
              <Field label="Business name" value={account.verifiedName || "—"} />
              <Field label="WhatsApp number" value={account.displayPhone || "—"} />
              <Field label="Quality rating" value={account.qualityRating ?? "Not reported"} />
              <Field label="Connected" value={formatDateTime(account.connectedAt, timeZone)} />
              <Field label="Account ID" value={account.wabaId} mono />
              <Field label="Phone number ID" value={account.phoneNumberId} mono />
            </dl>
            {account.provider === "mock" && <p className="text-xs text-muted-foreground">This is a test connection: nothing reaches real customers.</p>}
            {!readOnly && (
              <Button variant="outline" size="sm" onClick={() => setConfirmDisconnect(true)} disabled={busy !== null}>
                <Unplug className="size-4" /> Disconnect
              </Button>
            )}
          </div>
        )}

        {account && account.status === "invalid" && (
          <Alert variant="destructive" className="mb-4">
            <TriangleAlert />
            <AlertTitle>WhatsApp rejected the saved access token</AlertTitle>
            <AlertDescription>Paste a new token below to reconnect. Paused campaigns can then be resumed.</AlertDescription>
          </Alert>
        )}

        {needsForm && (
          <div className="space-y-4">
            {!account && (
              <ol className="list-decimal space-y-1 pl-5 text-xs text-muted-foreground">
                <li>In Meta Business Manager, create (or open) a WhatsApp Business Account and add your phone number.</li>
                <li>In your Meta developer app, create a <b>System User</b> access token with the <code>whatsapp_business_messaging</code> and <code>whatsapp_business_management</code> permissions.</li>
                <li>Copy the <b>WhatsApp Business Account ID</b> and the <b>Phone number ID</b> from WhatsApp Manager → API setup, and paste them with the token here.</li>
                <li>Create marketing message templates in WhatsApp Manager and wait for Meta to approve them.</li>
              </ol>
            )}
            {!setup.tokenKeyConfigured && setup.provider && (
              <Alert variant="destructive">
                <TriangleAlert />
                <AlertTitle>Token encryption is not configured</AlertTitle>
                <AlertDescription>An administrator must set <code>WHATSAPP_TOKEN_KEY</code> before an access token can be stored.</AlertDescription>
              </Alert>
            )}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="wa-waba">WhatsApp Business Account ID</Label>
                <Input id="wa-waba" value={form.wabaId} onChange={(e) => setForm({ ...form, wabaId: e.target.value })} inputMode="numeric" disabled={readOnly} />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="wa-phone">Phone number ID</Label>
                <Input id="wa-phone" value={form.phoneNumberId} onChange={(e) => setForm({ ...form, phoneNumberId: e.target.value })} inputMode="numeric" disabled={readOnly} />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="wa-token">Access token</Label>
                <Input id="wa-token" type="password" autoComplete="off" value={form.accessToken} onChange={(e) => setForm({ ...form, accessToken: e.target.value })} disabled={readOnly} placeholder="Stored encrypted. It is never shown again." />
              </div>
            </div>
            <Button onClick={connect} disabled={readOnly || busy !== null || !setup.provider || !form.wabaId || !form.phoneNumberId || !form.accessToken}>
              {busy === "connect" && <Loader2 className="size-4 animate-spin" />} {account ? "Reconnect" : "Connect WhatsApp"}
            </Button>
          </div>
        )}
      </SectionCard>

      {account && (
        <SectionCard
          title="Delivery updates"
          description="WhatsApp reports delivered, read and failed messages to a webhook. Without it NexoraLabsAI can only say a message was submitted."
          actions={<Badge variant={setup.webhookReady ? "default" : "outline"}>{setup.webhookReady ? "Configured" : "Not configured"}</Badge>}
        >
          <div className="space-y-2 text-xs text-muted-foreground">
            <p>
              In your Meta app, open WhatsApp → Configuration and set the callback URL to <code className="rounded bg-surface px-1 py-0.5">{origin || "https://your-domain"}/api/whatsapp/webhook</code>, enter the same verify token as <code>META_WEBHOOK_VERIFY_TOKEN</code>, and subscribe to <b>messages</b>.
            </p>
            {!setup.webhookReady && <p className="text-destructive">An administrator still needs to set META_APP_SECRET and META_WEBHOOK_VERIFY_TOKEN.</p>}
          </div>
        </SectionCard>
      )}

      <SectionCard
        title="Message templates"
        description="WhatsApp only lets a business start a conversation with a template Meta has approved. Templates are created and approved in WhatsApp Manager; NexoraLabsAI reads and uses them."
        actions={
          account?.status === "connected" && !readOnly && (
            <Button variant="outline" size="sm" onClick={sync} disabled={busy !== null}>
              {busy === "sync" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />} Sync from WhatsApp
            </Button>
          )
        }
      >
        {templates.length === 0 ? (
          <p className="py-4 text-center text-sm text-muted-foreground">
            {account?.status === "connected" ? "No templates yet. Create a marketing template in WhatsApp Manager, wait for approval, then press Sync." : "Connect your WhatsApp account to load its templates."}
          </p>
        ) : (
          <div className="space-y-3">
            {approved === 0 && (
              <Alert>
                <TriangleAlert />
                <AlertTitle>No approved templates</AlertTitle>
                <AlertDescription>Campaigns can only use approved templates. Check the status in WhatsApp Manager, then sync again.</AlertDescription>
              </Alert>
            )}
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Language</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="hidden md:table-cell">Variables</TableHead>
                    <TableHead className="hidden md:table-cell">Header</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {templates.map((t) => (
                    <TableRow key={t.id}>
                      <TableCell>
                        <div className="font-medium">{t.name}</div>
                        <div className="line-clamp-2 max-w-md text-xs text-muted-foreground">{t.body}</div>
                      </TableCell>
                      <TableCell className="text-xs">{t.language}</TableCell>
                      <TableCell className="text-xs">{t.category.toLowerCase()}</TableCell>
                      <TableCell>
                        <Badge variant={t.status === "APPROVED" ? "default" : t.status === "PENDING" ? "secondary" : "destructive"}>
                          {t.status === "APPROVED" && <CheckCircle2 />} {t.status.toLowerCase()}
                        </Badge>
                      </TableCell>
                      <TableCell className="hidden text-xs md:table-cell">{t.bodyVariables}</TableCell>
                      <TableCell className="hidden text-xs md:table-cell">{t.headerFormat === "NONE" ? "—" : t.headerFormat.toLowerCase()}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </SectionCard>

      <Dialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Disconnect WhatsApp?</DialogTitle>
            <DialogDescription>The stored access token is deleted. Campaigns in progress will pause until you connect again. Contacts and past results are kept.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmDisconnect(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={disconnect}>
              Disconnect
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Field({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={mono ? "font-mono text-xs" : "font-medium"}>{value}</dd>
    </div>
  );
}
