"use client";

import { useCallback, useEffect, useState } from "react";
import { Link2, Loader2, Lock, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { SocialConnection } from "@/lib/types";

interface State {
  publishing: { enabled: boolean; provider: string | null };
  connections: SocialConnection[];
}

/** Where an owner links the business's publishing account (a provider profile key, stored encrypted). */
export function ConnectionsSettings({ lockedReason }: { lockedReason?: string }) {
  const [state, setState] = useState<State | null>(null);
  const [profileKey, setProfileKey] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/social/connection", { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as { data?: State };
      if (res.ok && json.data) setState(json.data);
    } catch {
      // Offline: leave the card empty.
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loads the connection once on mount
    void load();
  }, [load]);

  const call = async (init: RequestInit, done: string) => {
    setBusy(true);
    try {
      const res = await fetch("/api/social/connection", { ...init, headers: { "content-type": "application/json" } });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Something went wrong");
      toast.success(done);
      setProfileKey("");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  };

  if (!state) return null;
  const connection = state.connections[0];

  return (
    <SectionCard
      title="Publishing"
      description="Post finished content straight to your social accounts."
      actions={lockedReason ? <Lock className="size-4 text-muted-foreground" aria-label={lockedReason} /> : undefined}
    >
      {!state.publishing.enabled ? (
        <p className="text-sm text-muted-foreground">Publishing is not set up on this server yet.</p>
      ) : (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">
            Provider: <span className="font-medium capitalize text-foreground">{state.publishing.provider}</span>.{" "}
            {connection ? (
              <>
                Connected as <span className="font-medium text-foreground">{connection.label || "your account"}</span>.
              </>
            ) : (
              "Posts go to the accounts linked to the server's own profile unless you add your business's profile key."
            )}
          </p>
          <form
            className="grid gap-3 sm:grid-cols-2"
            onSubmit={(e) => {
              e.preventDefault();
              void call({ method: "PUT", body: JSON.stringify({ profileKey, label }) }, "Saved");
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="conn-label">Name</Label>
              <Input id="conn-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. SmileCare Instagram" maxLength={80} disabled={Boolean(lockedReason) || busy} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="conn-key">Profile key</Label>
              <Input id="conn-key" type="password" value={profileKey} onChange={(e) => setProfileKey(e.target.value)} placeholder={connection ? "•••••••• (enter a new one to replace)" : "From your publishing provider"} autoComplete="off" disabled={Boolean(lockedReason) || busy} />
            </div>
            <div className="flex justify-end gap-2 sm:col-span-2">
              {connection && (
                <Button type="button" variant="outline" size="sm" className="gap-1.5" disabled={Boolean(lockedReason) || busy} onClick={() => void call({ method: "DELETE" }, "Disconnected")}>
                  <Trash2 className="size-3.5" /> Disconnect
                </Button>
              )}
              <Button type="submit" size="sm" className="gap-1.5" disabled={Boolean(lockedReason) || busy || profileKey.trim().length < 8}>
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Link2 className="size-3.5" />} {connection ? "Replace key" : "Connect"}
              </Button>
            </div>
          </form>
          <p className="text-[11px] text-muted-foreground">The key is stored encrypted and is never shown again.</p>
        </div>
      )}
    </SectionCard>
  );
}
