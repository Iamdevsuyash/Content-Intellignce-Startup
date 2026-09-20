"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Plus, Users } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { Competitor, ContentFormat } from "@/lib/types";
import { AddCompetitorDialog } from "./add-competitor-dialog";
import { CompetitorCard } from "./competitor-card";
import { CompetitorSheet } from "./competitor-sheet";
import { ComparisonCharts } from "./comparison-charts";
import { GapAnalysis } from "./gap-analysis";
import { PopularTopics } from "./popular-topics";

export interface YouStats {
  name: string;
  handle: string;
  followers: number;
  followerHistory: number[];
  postsPerWeek: number;
  avgEngagementRate: number;
  avgReach: number;
  trendAdoption: number;
  formatMix: Record<ContentFormat, number>;
}

interface Props {
  initialCompetitors: Competitor[];
  you: YouStats;
}

export function CompetitorsView({ initialCompetitors, you }: Props) {
  const [competitors, setCompetitors] = useState<Competitor[]>(initialCompetitors);
  const [addOpen, setAddOpen] = useState(false);
  const [removing, setRemoving] = useState<Competitor | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [drill, setDrill] = useState<Competitor | null>(null);
  const [selected, setSelected] = useState<string[]>(() => initialCompetitors.slice(0, 3).map((c) => c.id));

  const selectedCompetitors = useMemo(() => competitors.filter((c) => selected.includes(c.id)), [competitors, selected]);

  const onAdded = (c: Competitor) => {
    setCompetitors((list) => [...list, c]);
    setSelected((s) => (s.length < 4 ? [...s, c.id] : s));
    toast.success(`${c.name} added`, { description: "Profile synthesised — comparison charts updated." });
  };

  const confirmRemove = async () => {
    if (!removing) return;
    setRemoveBusy(true);
    const target = removing;
    setCompetitors((list) => list.filter((c) => c.id !== target.id));
    setSelected((s) => s.filter((id) => id !== target.id));
    setRemoving(null);
    try {
      const res = await fetch("/api/competitors", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: target.id }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Failed to remove");
      toast.success(`${target.name} removed`);
    } catch (err) {
      setCompetitors((list) => [...list, target]);
      toast.error(err instanceof Error ? err.message : "Failed to remove competitor");
    } finally {
      setRemoveBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Competitor Intelligence"
        description={`Benchmark ${you.name} against ${competitors.length} local competitor${competitors.length === 1 ? "" : "s"} — posting frequency, engagement, growth patterns and the content gaps you can own.`}
        actions={
          <Button onClick={() => setAddOpen(true)} className="gap-1.5">
            <Plus className="size-4" />
            Add competitor
          </Button>
        }
      />

      {competitors.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No competitors tracked yet"
          description="Add the clinics and brands you compete with for attention. We'll benchmark cadence, engagement and topics against your account."
          action={
            <Button onClick={() => setAddOpen(true)} className="gap-1.5">
              <Plus className="size-4" />
              Add your first competitor
            </Button>
          }
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            <AnimatePresence initial={false}>
              {competitors.map((c, i) => (
                <motion.div key={c.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ duration: 0.25, delay: Math.min(i, 5) * 0.04 }}>
                  <CompetitorCard competitor={c} you={you} onOpen={() => setDrill(c)} onRemove={() => setRemoving(c)} />
                </motion.div>
              ))}
            </AnimatePresence>
          </div>

          <ComparisonCharts you={you} competitors={competitors} selected={selected} onSelectedChange={setSelected} selectedCompetitors={selectedCompetitors} />

          <div className="grid gap-4 lg:grid-cols-3">
            <SectionCard title="Popular topics" description="What competitors post about most" className="lg:col-span-1">
              <PopularTopics competitors={competitors} />
            </SectionCard>
            <div className="lg:col-span-2">
              <GapAnalysis />
            </div>
          </div>
        </>
      )}

      <AddCompetitorDialog open={addOpen} onOpenChange={setAddOpen} onAdded={onAdded} />
      <CompetitorSheet competitor={drill} you={you} onOpenChange={(o) => !o && setDrill(null)} />

      <Dialog open={Boolean(removing)} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Remove {removing?.name}?</DialogTitle>
            <DialogDescription>They will disappear from comparisons and the gap analysis. You can add them again at any time.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRemoving(null)} disabled={removeBusy}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmRemove} disabled={removeBusy}>
              Remove
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
