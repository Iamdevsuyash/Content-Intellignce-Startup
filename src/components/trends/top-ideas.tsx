"use client";

import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { AIMetaBadge } from "@/components/shared/ai-meta";
import { TrendLabelBadge } from "@/components/shared/badges";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { AIMeta } from "@/lib/ai/browser";
import type { TrendDiscovery } from "@/lib/ai/schemas";
import type { Trend } from "@/lib/types";
import { IdeaRow, IdeasSkeleton } from "./trend-ideas";

interface Props {
  loading: boolean;
  result: TrendDiscovery | null;
  meta: AIMeta | null;
  error: string | null;
  trends: Trend[];
  onClose: () => void;
}

export function TopIdeasPanel({ loading, result, meta, error, trends, onClose }: Props) {
  const visible = loading || result || error;
  return (
    <AnimatePresence initial={false}>
      {visible && (
        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} transition={{ duration: 0.25 }} className="overflow-hidden">
          <Card className="gap-4 border-primary/25 p-5">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-[15px] font-semibold tracking-tight">AI ideas for your top opportunities</h3>
                  <AIMetaBadge meta={meta} />
                </div>
                {loading && <p className="mt-1 text-xs text-muted-foreground">Ranking trends and drafting hooks for {trends.length ? "your account" : "the account"}…</p>}
                {result && <p className="mt-1 text-sm text-foreground/85">{result.headline}</p>}
                {error && <p className="mt-1 text-xs text-destructive">{error}</p>}
              </div>
              <Button variant="ghost" size="icon" className="size-7" onClick={onClose} aria-label="Close">
                <X className="size-4" />
              </Button>
            </div>
            {loading && (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {Array.from({ length: 3 }).map((_, i) => (
                  <IdeasSkeleton key={i} count={2} />
                ))}
              </div>
            )}
            {result && (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {result.recommendations.map((rec) => {
                  const trend = trends.find((t) => t.id === rec.trendId);
                  if (!trend) return null;
                  return (
                    <div key={rec.trendId} className="space-y-2">
                      <div className="flex items-center gap-2">
                        <TrendLabelBadge label={trend.label} />
                        <span className="truncate text-[13px] font-medium">{trend.name}</span>
                      </div>
                      {rec.ideas.slice(0, 2).map((idea, i) => (
                        <IdeaRow key={i} idea={idea} trend={trend} />
                      ))}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
