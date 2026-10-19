"use client";

import { Database, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface Props {
  workspaceName: string;
  location: string;
  counts: { posts: number; days: number; trends: number; competitors: number };
  source: "static" | "prisma";
}

export function DataSettings({ workspaceName, location, counts, source }: Props) {
  const [open, setOpen] = useState(false);

  const reset = () => {
    try {
      const keys = Object.keys(window.localStorage).filter((k) => k.startsWith("sitare."));
      keys.forEach((k) => window.localStorage.removeItem(k));
      toast.success(`Cleared ${keys.length} local item${keys.length === 1 ? "" : "s"}`, { description: "Calendar overrides, chat history and AI settings were reset." });
    } catch {
      toast.error("Could not access local storage");
    }
    setOpen(false);
    setTimeout(() => window.location.reload(), 600);
  };

  return (
    <SectionCard title="Data" description="Where your analytics come from and what is stored locally.">
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-2xl border border-border bg-surface p-4">
          <span className="rounded-xl bg-primary/10 p-2 text-primary">
            <Database className="size-4" />
          </span>
          <div className="min-w-0 text-sm">
            <div className="font-medium">
              Demo dataset: {workspaceName}, {location.split(",")[0]}
            </div>
            <div className="mt-0.5 text-xs text-muted-foreground">
              {counts.posts} posts · {Math.round(counts.days / 30)} months of daily analytics ({counts.days} days) · {counts.trends} trends · {counts.competitors} competitors
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Source: {source === "prisma" ? "PostgreSQL via Prisma" : "in-memory seed (no database configured)"}. Real platform connectors (Instagram Graph, YouTube Data, LinkedIn) plug into the same repository interface.
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="text-xs text-muted-foreground">Local data includes calendar changes, strategist chat history and browser-side AI settings.</div>
          <Button variant="destructive" size="sm" className="gap-1.5" onClick={() => setOpen(true)}>
            <Trash2 className="size-3.5" /> Reset local data
          </Button>
        </div>
      </div>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reset local data?</DialogTitle>
            <DialogDescription>This clears calendar overrides, strategist chat history and AI provider settings stored in this browser. The demo dataset itself is untouched.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={reset}>
              Reset
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </SectionCard>
  );
}
