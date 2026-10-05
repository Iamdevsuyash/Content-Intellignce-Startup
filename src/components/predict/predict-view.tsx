"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Check, Gauge, Loader2 } from "lucide-react";
import { PageHeader } from "@/components/shared/page-header";
import { Card } from "@/components/ui/card";
import { callAI, type AIMeta } from "@/lib/ai/browser";
import type { PredictionNarrative } from "@/lib/ai/schemas";
import type { accountSignals } from "@/lib/analytics/aggregate";
import { computePerformanceScore, inferCategory, type ScoreResult } from "@/lib/scoring/performance-score";
import { CONTENT_FORMATS, type ContentCategory, type Industry, type Platform, type Trend } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PredictForm, type PredictFormState } from "./predict-form";
import { PredictionResults } from "./prediction-results";

interface Props {
  trends: Trend[];
  signals: ReturnType<typeof accountSignals>;
  industry: Industry;
  platforms: Platform[];
}

const EXAMPLES = [
  { idea: "Dentist reacts to the viral lemon and baking soda whitening hack and shows what it does to enamel", hook: "Please don't put this on your teeth." },
  { idea: "Before and after reveal of an 8-month invisible aligner case with the patient's reaction", hook: "8 months. Zero metal. Watch the reveal." },
  { idea: "Honest cost breakdown of dental implants in Varanasi including EMI options and what's not included", hook: "What an implant actually costs here — no hidden fees." },
];

const STEPS = ["Analysing hook strength", "Matching live trends", "Checking audience interest", "Estimating reach and virality", "Drafting improvements"];

interface Result {
  score: ScoreResult;
  narrative: PredictionNarrative;
  meta: AIMeta;
  input: { idea: string; platform: Platform; format: PredictFormState["format"]; category: ContentCategory };
}

export function PredictView({ trends, signals, industry, platforms }: Props) {
  const params = useSearchParams();
  const initialIdea = params.get("idea") ?? "";
  const formatParam = params.get("format");
  const [state, setState] = useState<PredictFormState>({
    idea: initialIdea,
    hook: "",
    platform: platforms[0] ?? "instagram",
    format: (CONTENT_FORMATS as string[]).includes(formatParam ?? "") ? (formatParam as PredictFormState["format"]) : "reel",
    category: "auto",
    postingHour: 19,
    postingDay: 3,
  });
  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const autoRan = useRef(false);

  const onChange = useCallback((next: Partial<PredictFormState>) => setState((s) => ({ ...s, ...next })), []);

  // Live instant score (pure heuristic, client-side). Deferred so typing stays responsive.
  const deferred = useDeferredValue(state);
  const preview = useMemo(() => {
    if (deferred.idea.trim().length < 5) return null;
    return computePerformanceScore({
      idea: deferred.idea,
      hook: deferred.hook || undefined,
      platform: deferred.platform,
      format: deferred.format,
      category: deferred.category === "auto" ? undefined : deferred.category,
      industry,
      postingHour: deferred.postingHour,
      postingDay: deferred.postingDay,
      trends,
      accountSignals: signals,
    }).score;
  }, [deferred, industry, trends, signals]);

  const predict = useCallback(async () => {
    if (state.idea.trim().length < 5) return;
    setLoading(true);
    setError(null);
    setStep(0);
    const ticker = setInterval(() => setStep((s) => Math.min(s + 1, STEPS.length - 1)), 550);
    try {
      const res = await callAI<{ score: ScoreResult; narrative: PredictionNarrative }>("/api/ai/predict", {
        idea: state.idea.trim(),
        hook: state.hook.trim() || undefined,
        platform: state.platform,
        format: state.format,
        category: state.category === "auto" ? undefined : state.category,
        postingHour: state.postingHour,
        postingDay: state.postingDay,
      });
      setResult({
        score: res.data.score,
        narrative: res.data.narrative,
        meta: res.meta,
        input: { idea: state.idea.trim(), platform: state.platform, format: state.format, category: state.category === "auto" ? inferCategory(state.idea) : state.category },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Prediction failed");
    } finally {
      clearInterval(ticker);
      setLoading(false);
    }
  }, [state]);

  // Auto-run when arriving with ?idea=
  useEffect(() => {
    if (initialIdea && !autoRan.current) {
      autoRan.current = true;
      void predict();
    }
  }, [initialIdea, predict]);

  const stepList = useMemo(() => STEPS, []);

  return (
    <div className="space-y-6">
      <PageHeader title="Predict Performance" description="Score an idea before you post. The heuristic model explains every factor; AI suggests the edits that lift it." />

      <div className="grid gap-6 lg:grid-cols-[400px_1fr]">
        <div className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          <PredictForm state={state} onChange={onChange} onSubmit={predict} loading={loading} platforms={platforms.length ? platforms : ["instagram", "facebook", "youtube", "linkedin"]} previewScore={preview} />
        </div>

        <div className="min-w-0">
          <AnimatePresence mode="wait">
            {loading ? (
              <motion.div key="loading" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <Card className="gap-0 p-6">
                  <div className="flex items-center gap-3">
                    <Loader2 className="size-5 animate-spin text-primary" />
                    <div>
                      <div className="text-sm font-semibold">Predicting performance</div>
                      <div className="text-xs text-muted-foreground">Usually takes a few seconds</div>
                    </div>
                  </div>
                  <ul className="mt-5 space-y-2.5">
                    {stepList.map((s, i) => (
                      <li key={s} className={cn("flex items-center gap-2.5 text-sm transition-colors", i < step ? "text-success" : i === step ? "text-foreground" : "text-muted-foreground/60")}>
                        <span className={cn("flex size-5 items-center justify-center rounded-full border", i < step ? "border-success bg-success/15" : i === step ? "border-primary" : "border-border")}>
                          {i < step ? <Check className="size-3" /> : i === step ? <span className="size-2 animate-pulse rounded-full bg-primary" /> : null}
                        </span>
                        {s}…
                      </li>
                    ))}
                  </ul>
                  <div className="mt-6 grid grid-cols-3 gap-3">
                    {Array.from({ length: 3 }).map((_, i) => (
                      <div key={i} className="h-20 animate-pulse rounded-lg bg-foreground/8" />
                    ))}
                  </div>
                  <div className="mt-3 h-40 animate-pulse rounded-lg bg-foreground/8" />
                </Card>
              </motion.div>
            ) : error ? (
              <motion.div key="error" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <Card className="border-destructive/30 p-6">
                  <div className="text-sm font-semibold text-destructive">Prediction failed</div>
                  <p className="mt-1 text-xs text-muted-foreground">{error}</p>
                  <button type="button" onClick={predict} className="mt-3 text-xs font-medium text-primary underline-offset-2 hover:underline">
                    Try again
                  </button>
                </Card>
              </motion.div>
            ) : result ? (
              <motion.div key={result.score.score + result.input.idea} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <PredictionResults
                  score={result.score}
                  narrative={result.narrative}
                  meta={result.meta}
                  idea={result.input.idea}
                  platform={result.input.platform}
                  format={result.input.format}
                  category={result.input.category}
                  onUseHook={(hook) => {
                    onChange({ hook });
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                />
              </motion.div>
            ) : (
              <motion.div key="empty" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
                <Card className="flex flex-col items-center gap-0 border-dashed p-8 text-center md:p-12">
                  <span className="rounded-full bg-primary/10 p-3.5 text-primary">
                    <Gauge className="size-6" />
                  </span>
                  <h3 className="mt-4 text-base font-semibold">Know before you post</h3>
                  <p className="mt-1 max-w-md text-sm text-muted-foreground">Describe an idea on the left. You&apos;ll get a 0–100 potential score, expected reach, virality odds and an explainable breakdown across hook, trend, audience, competition, format and timing.</p>
                  <div className="mt-6 w-full max-w-lg text-left">
                    <div className="mb-2 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">Try an example</div>
                    <div className="flex flex-col gap-2">
                      {EXAMPLES.map((ex) => (
                        <button
                          key={ex.idea}
                          type="button"
                          onClick={() => onChange({ idea: ex.idea, hook: ex.hook })}
                          className="rounded-lg border border-border bg-surface px-3.5 py-2.5 text-left text-xs leading-relaxed text-foreground/85 transition-colors hover:border-primary/40 hover:bg-accent"
                        >
                          <span className="font-medium text-foreground">“{ex.hook}”</span> — {ex.idea}
                        </button>
                      ))}
                    </div>
                  </div>
                </Card>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
}
