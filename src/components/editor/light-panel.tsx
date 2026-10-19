"use client";

import { Contrast, Droplet, RotateCcw, Sun, Thermometer, type LucideIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { LOOK_KEYS, LOOK_PRESETS, applyLookMatrix, applyPreset, isNeutralLook, lookMatrix, presetOf, setLookValue, type LookKey, type LookPresetId } from "@/lib/editor/looks";
import type { EditPlan } from "@/lib/editor/types";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

interface LightPanelProps {
  plan: EditPlan;
  disabled?: boolean;
  onPlan: (plan: EditPlan) => void;
}

const SLIDERS: Record<LookKey, { icon: LucideIcon; label: MessageKey }> = {
  brightness: { icon: Sun, label: "editor.light.brightness" },
  contrast: { icon: Contrast, label: "editor.light.contrast" },
  saturation: { icon: Droplet, label: "editor.light.saturation" },
  warmth: { icon: Thermometer, label: "editor.light.warmth" },
};
const PRESET_LABEL: Record<LookPresetId, MessageKey> = {
  natural: "editor.light.natural",
  brighter: "editor.light.brighter",
  warm: "editor.light.warm",
  punchy: "editor.light.punchy",
  cool: "editor.light.cool",
};
/** A warm mid skin tone: what each preset does to it is shown on its chip. */
const SAMPLE: [number, number, number] = [196, 150, 122];

/** Whole-video lighting: one-tap looks and four sliders. The player above shows the change as it plays. */
export function LightPanel({ plan, disabled, onPlan }: LightPanelProps) {
  const t = useT();
  const { look } = plan;
  const active = presetOf(look);

  return (
    <div className="space-y-5">
      <div className="space-y-2">
        <div className="text-sm font-medium">{t("editor.light.presets")}</div>
        <div className="flex flex-wrap gap-2">
          {LOOK_PRESETS.map((p) => {
            const [r, g, b] = applyLookMatrix(lookMatrix(p.look), SAMPLE);
            return (
              <button
                key={p.id}
                type="button"
                disabled={disabled}
                aria-pressed={active === p.id}
                onClick={() => onPlan(applyPreset(plan, p.id))}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
                  active === p.id ? "border-primary bg-primary/10 font-medium text-primary" : "border-border hover:border-primary/50",
                )}
              >
                <span aria-hidden className="size-4 rounded-full ring-1 ring-black/10" style={{ background: `rgb(${r} ${g} ${b})` }} />
                {t(PRESET_LABEL[p.id])}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-4">
        {LOOK_KEYS.map((key) => {
          const { icon: Icon, label } = SLIDERS[key];
          const value = look[key];
          return (
            <div key={key} className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="inline-flex items-center gap-2">
                  <Icon className="size-4 text-muted-foreground" /> {t(label)}
                </span>
                <span className="tabular-nums text-muted-foreground">{value > 0 ? `+${Math.round(value * 100)}` : Math.round(value * 100)}</span>
              </div>
              <Slider min={-1} max={1} step={0.05} value={[value]} disabled={disabled} aria-label={t(label)} onValueChange={([v]) => onPlan(setLookValue(plan, key, v))} />
            </div>
          );
        })}
      </div>

      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-muted-foreground">{t("editor.light.hint")}</p>
        <Button type="button" size="sm" variant="ghost" disabled={disabled || isNeutralLook(look)} onClick={() => onPlan(applyPreset(plan, "natural"))}>
          <RotateCcw className="size-4" /> {t("editor.light.reset")}
        </Button>
      </div>
    </div>
  );
}
