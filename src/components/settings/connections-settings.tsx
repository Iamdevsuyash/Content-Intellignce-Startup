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
  /** Direct providers: the accounts this server can connect, and the ones this business has. */
  oauth?: { available: string[]; connected: string[] };
}

const PLATFORM_NAMES: Record<string, string> = { instagram: "Instagram", youtube: "YouTube" };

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
    // Back from a platform's consent screen: say how it went, then tidy the address bar.
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get("social");
    if (outcome) {
      if (outcome === "connected") toast.success("Account connected");
      else toast.error(params.get("reason") || "Could not connect the account");
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, [load]);

  const startOAuth = async (platform: string) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/social/oauth/${platform}/authorize`, { cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as { data?: { url: string }; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Something went wrong");
      window.location.assign(json.data.url);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  };

  const call = async (init: RequestInit, done: string, query = "") => {
    setBusy(true);
    try {
      const res = await fetch(`/api/social/connection${query}`, { ...init, headers: { "content-type": "application/json" } });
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
  const isDirect = ["meta", "youtube", "direct"].includes(state.publishing.provider ?? "");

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
            ) : isDirect ? (
              "Connect the accounts you post to."
            ) : (
              "Posts go to the accounts linked to the server's own profile unless you add your business's profile key."
            )}
          </p>
          {isDirect ? (
            <div className="flex flex-wrap items-center gap-2">
              {(state.oauth?.available ?? []).map((platform) => {
                const connected = state.oauth!.connected.includes(platform);
                return (
                  <div key={platform} className="flex items-center gap-1">
                    <Button type="button" size="sm" variant={connected ? "outline" : "default"} className="gap-1.5" disabled={Boolean(lockedReason) || busy} onClick={() => void startOAuth(platform)}>
                      <Link2 className="size-3.5" /> {connected ? "Reconnect" : "Connect"} {PLATFORM_NAMES[platform] ?? platform}
                    </Button>
                    {connected && (
                      <Button type="button" size="icon" variant="ghost" aria-label={`Disconnect ${PLATFORM_NAMES[platform] ?? platform}`} disabled={Boolean(lockedReason) || busy} onClick={() => void call({ method: "DELETE" }, "Disconnected", `?platform=${platform}`)}>
                        <Trash2 className="size-3.5" />
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          ) : null}
          <form
            hidden={isDirect}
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
          <p className="text-[11px] text-muted-foreground">{isDirect ? "Access is stored encrypted and is never shown again." : "The key is stored encrypted and is never shown again."}</p>
        </div>
      )}
    </SectionCard>
  );
}
