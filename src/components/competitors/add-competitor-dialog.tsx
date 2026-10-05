"use client";

import { useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { PLATFORMS, PLATFORM_META, type Competitor, type Platform } from "@/lib/types";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdded: (competitor: Competitor) => void;
}

const initial = { name: "", handle: "", platform: "instagram" as Platform, location: "", followers: "" };

export function AddCompetitorDialog({ open, onOpenChange, onAdded }: Props) {
  const [form, setForm] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (form.name.trim().length < 2 || form.handle.trim().length < 2) {
      setError("Name and handle are required.");
      return;
    }
    setBusy(true);
    try {
      const body: Record<string, unknown> = { name: form.name.trim(), handle: form.handle.trim(), platform: form.platform };
      if (form.location.trim()) body.location = form.location.trim();
      if (form.followers.trim()) body.followers = Number(form.followers);
      const res = await fetch("/api/competitors", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      const json = (await res.json()) as { data?: Competitor; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? "Could not add competitor");
      onAdded(json.data);
      setForm(initial);
      onOpenChange(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Could not add competitor";
      setError(msg);
      toast.error(msg);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Add a competitor</DialogTitle>
            <DialogDescription>We&apos;ll build a benchmark profile from the handle. Connect a platform API later to replace the synthesised metrics with live data.</DialogDescription>
          </DialogHeader>

          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="comp-name">Name</Label>
              <Input id="comp-name" placeholder="e.g. Kashi Smile Clinic" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} autoFocus />
            </div>
            <div className="grid grid-cols-5 gap-3">
              <div className="col-span-3 grid gap-1.5">
                <Label htmlFor="comp-handle">Handle</Label>
                <Input id="comp-handle" placeholder="@kashismile" value={form.handle} onChange={(e) => setForm({ ...form, handle: e.target.value })} />
              </div>
              <div className="col-span-2 grid gap-1.5">
                <Label>Platform</Label>
                <Select value={form.platform} onValueChange={(v) => setForm({ ...form, platform: v as Platform })}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {PLATFORMS.map((p) => (
                      <SelectItem key={p} value={p}>
                        {PLATFORM_META[p].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor="comp-location">Location <span className="text-muted-foreground">(optional)</span></Label>
                <Input id="comp-location" placeholder="Varanasi" value={form.location} onChange={(e) => setForm({ ...form, location: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="comp-followers">Followers <span className="text-muted-foreground">(optional)</span></Label>
                <Input id="comp-followers" type="number" min={0} placeholder="12000" value={form.followers} onChange={(e) => setForm({ ...form, followers: e.target.value })} />
              </div>
            </div>
            {error && <p className="text-xs text-destructive">{error}</p>}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy} className="gap-1.5">
              {busy && <Loader2 className="size-4 animate-spin" />}
              Add competitor
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
