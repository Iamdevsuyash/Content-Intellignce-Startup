"use client";

import { AnimatePresence, motion } from "framer-motion";
import { Clock, Loader2, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { CONTENT_FORMATS, FORMAT_META, INDUSTRIES, PLATFORM_META, PLATFORMS, TONES, type ContentFormat, type Industry, type Platform, type Tone } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { Generation } from "./generator-workbench";

export interface GeneratorFormValues {
  industry: Industry;
  platform: Platform;
  contentType: ContentFormat;
  audience: string;
  tone: Tone;
  topic: string;
}

interface Props {
  values: GeneratorFormValues;
  onChange: (v: GeneratorFormValues) => void;
  onSubmit: () => void;
  loading: boolean;
  history: Generation[];
  activeId: string | null;
  onSelectHistory: (id: string) => void;
}

const STEPS = ["Studying your best posts…", "Matching live trends…", "Writing the hook…", "Scripting scenes…", "Scoring the idea…"];

function LoadingSteps() {
  const [i, setI] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setI((x) => Math.min(x + 1, STEPS.length - 1)), 700);
    return () => clearInterval(t);
  }, []);
  return (
    <AnimatePresence mode="wait">
      <motion.span key={i} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.2 }}>
        {STEPS[i]}
      </motion.span>
    </AnimatePresence>
  );
}

export function GeneratorForm({ values, onChange, onSubmit, loading, history, activeId, onSelectHistory }: Props) {
  const set = <K extends keyof GeneratorFormValues>(k: K, v: GeneratorFormValues[K]) => onChange({ ...values, [k]: v });
  const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

  return (
    <div className="space-y-4">
      <Card className="gap-4 p-5">
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!loading) onSubmit();
          }}
        >
          <div className="space-y-1.5">
            <Label>Industry</Label>
            <Select value={values.industry} onValueChange={(v) => set("industry", v as Industry)}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INDUSTRIES.map((i) => (
                  <SelectItem key={i.value} value={i.value}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label>Platform</Label>
              <Select value={values.platform} onValueChange={(v) => set("platform", v as Platform)}>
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
            <div className="space-y-1.5">
              <Label>Content type</Label>
              <Select value={values.contentType} onValueChange={(v) => set("contentType", v as ContentFormat)}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CONTENT_FORMATS.map((f) => (
                    <SelectItem key={f} value={f}>
                      {FORMAT_META[f].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="audience">Target audience</Label>
            <Input id="audience" value={values.audience} onChange={(e) => set("audience", e.target.value)} placeholder="e.g. Parents of young children" maxLength={200} />
          </div>

          <div className="space-y-1.5">
            <Label>Tone</Label>
            <div className="flex flex-wrap gap-1.5">
              {TONES.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => set("tone", t)}
                  className={cn(
                    "rounded-md border px-2.5 py-1 text-xs font-medium transition-colors",
                    values.tone === t ? "border-primary/50 bg-primary/15 text-primary" : "border-border bg-surface text-muted-foreground hover:text-foreground",
                  )}
                >
                  {capitalize(t)}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="topic">
              Topic <span className="font-normal text-muted-foreground">(optional)</span>
            </Label>
            <Textarea id="topic" value={values.topic} onChange={(e) => set("topic", e.target.value)} placeholder="e.g. why gums bleed while brushing" rows={3} maxLength={300} />
          </div>

          <Button type="submit" className="w-full gap-2" disabled={loading || values.audience.trim().length < 2}>
            {loading ? (
              <>
                <Loader2 className="size-4 animate-spin" />
                <LoadingSteps />
              </>
            ) : (
              <>
                <Sparkles className="size-4" />
                Generate content
              </>
            )}
          </Button>
        </form>
      </Card>

      {history.length > 0 && (
        <Card className="gap-2 p-4">
          <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
            <Clock className="size-3.5" /> This session
          </div>
          <ul className="space-y-1">
            {history.map((g) => (
              <li key={g.id}>
                <button
                  type="button"
                  onClick={() => onSelectHistory(g.id)}
                  className={cn(
                    "flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors hover:bg-accent",
                    g.id === activeId && "bg-accent",
                  )}
                >
                  <span className="truncate">{g.result.hook}</span>
                  <span className="shrink-0 text-muted-foreground tabular">{g.result.predictedScore}</span>
                </button>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}
