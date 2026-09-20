"use client";

import { Gauge, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Textarea } from "@/components/ui/textarea";
import { fmtHour } from "@/lib/analytics/aggregate";
import { CATEGORY_META, CONTENT_CATEGORIES, CONTENT_FORMATS, FORMAT_META, PLATFORM_META, type ContentCategory, type ContentFormat, type Platform } from "@/lib/types";
import { scoreColor } from "@/components/shared/score-ring";

export interface PredictFormState {
  idea: string;
  hook: string;
  platform: Platform;
  format: ContentFormat;
  category: ContentCategory | "auto";
  postingHour: number;
  postingDay: number;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

interface Props {
  state: PredictFormState;
  onChange: (next: Partial<PredictFormState>) => void;
  onSubmit: () => void;
  loading: boolean;
  platforms: Platform[];
  previewScore: number | null;
}

export function PredictForm({ state, onChange, onSubmit, loading, platforms, previewScore }: Props) {
  const canSubmit = state.idea.trim().length >= 5 && !loading;
  return (
    <Card className="gap-5 p-5">
      <form
        className="space-y-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (canSubmit) onSubmit();
        }}
      >
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label htmlFor="idea">Content idea</Label>
            {previewScore !== null && (
              <span className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
                Instant score
                <span className="rounded-sm px-1.5 py-0.5 font-semibold tabular" style={{ background: `color-mix(in oklch, ${scoreColor(previewScore)} 18%, transparent)`, color: scoreColor(previewScore) }}>
                  {previewScore}
                </span>
              </span>
            )}
          </div>
          <Textarea
            id="idea"
            value={state.idea}
            onChange={(e) => onChange({ idea: e.target.value })}
            placeholder="e.g. A reel where our dentist reacts to the viral lemon-and-baking-soda whitening hack and shows what it does to enamel"
            rows={4}
            maxLength={1000}
            className="resize-none"
          />
          <div className="text-right text-[11px] text-muted-foreground tabular">{state.idea.length}/1000</div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="hook">
            Hook <span className="font-normal text-muted-foreground">(optional — first line viewers see)</span>
          </Label>
          <Input id="hook" value={state.hook} onChange={(e) => onChange({ hook: e.target.value })} placeholder="Please don't put this on your teeth." maxLength={300} />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label>Platform</Label>
            <Select value={state.platform} onValueChange={(v) => onChange({ platform: v as Platform })}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {platforms.map((p) => (
                  <SelectItem key={p} value={p}>
                    {PLATFORM_META[p].label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Format</Label>
            <Select value={state.format} onValueChange={(v) => onChange({ format: v as ContentFormat })}>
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
          <Label>Category</Label>
          <Select value={state.category} onValueChange={(v) => onChange({ category: v as ContentCategory | "auto" })}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="auto">Auto-detect from idea</SelectItem>
              {CONTENT_CATEGORIES.map((c) => (
                <SelectItem key={c} value={c}>
                  {CATEGORY_META[c].label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label>Posting time</Label>
            <span className="text-xs font-medium tabular">{fmtHour(state.postingHour)}</span>
          </div>
          <Slider min={0} max={23} step={1} value={[state.postingHour]} onValueChange={(v) => onChange({ postingHour: v[0] ?? 19 })} />
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span>12 AM</span>
            <span>6 AM</span>
            <span>12 PM</span>
            <span>6 PM</span>
            <span>11 PM</span>
          </div>
        </div>

        <div className="space-y-1.5">
          <Label>Day of week</Label>
          <Select value={String(state.postingDay)} onValueChange={(v) => onChange({ postingDay: Number(v) })}>
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {DAYS.map((d, i) => (
                <SelectItem key={d} value={String(i)}>
                  {d}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <Button type="submit" className="w-full gap-2" disabled={!canSubmit}>
          {loading ? <Loader2 className="size-4 animate-spin" /> : <Gauge className="size-4" />}
          {loading ? "Predicting…" : "Predict performance"}
        </Button>
      </form>
    </Card>
  );
}
