"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { maxCardSec, overlayOf, setCard } from "@/lib/editor/overlays";
import { missingFields, templateById, templatesOf } from "@/lib/editor/templates";
import { FIELD_MAX_CHARS, type EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

interface CardsPanelProps {
  plan: EditPlan;
  disabled?: boolean;
  onPlan: (plan: EditPlan) => void;
  /** The owner is working on this card: the player shows the moment it is on screen. */
  onShow?: (kind: "hook" | "followup") => void;
}

const KINDS = ["hook", "followup"] as const;
const round1 = (n: number) => Math.round(n * 10) / 10;

/** The opening hook and the closing card: pick one and fill its blanks; the player shows it exactly as the export will. */
export function CardsPanel({ plan, disabled, onPlan, onShow }: CardsPanelProps) {
  const t = useT();
  return (
    <div className="space-y-8">
      {KINDS.map((kind) => (
        <CardEditor key={kind} kind={kind} plan={plan} disabled={disabled} onPlan={onPlan} onShow={() => onShow?.(kind)} t={t} />
      ))}
      <p className="text-xs text-muted-foreground">{t("editor.cards.note")}</p>
    </div>
  );
}

interface CardEditorProps {
  kind: "hook" | "followup";
  plan: EditPlan;
  disabled?: boolean;
  onPlan: (plan: EditPlan) => void;
  onShow: () => void;
  t: ReturnType<typeof useT>;
}

function CardEditor({ kind, plan, disabled, onPlan, onShow, t }: CardEditorProps) {
  const saved = overlayOf(plan, kind);
  // What the owner is typing. The plan only holds the card once its required blanks are filled.
  const [templateId, setTemplateId] = useState<string | null>(saved?.templateId ?? null);
  const [fields, setFields] = useState<Record<string, string>>(saved?.fields ?? {});
  const [seconds, setSeconds] = useState<number | undefined>(saved?.durationSec);
  const tpl = templateId ? templateById(templateId) : undefined;
  const missing = templateId ? missingFields(templateId, fields) : [];

  const commit = (next: { templateId: string | null; fields: Record<string, string>; seconds?: number }) => {
    setTemplateId(next.templateId);
    setFields(next.fields);
    setSeconds(next.seconds);
    const complete = next.templateId !== null && missingFields(next.templateId, next.fields).length === 0;
    onPlan(setCard(plan, kind, complete ? { templateId: next.templateId!, fields: next.fields, durationSec: next.seconds } : null));
  };

  const longest = maxCardSec(plan);
  const shown = Math.min(seconds ?? tpl?.durationSec ?? 3, longest);
  const title = t(kind === "hook" ? "editor.cards.hookTitle" : "editor.cards.followTitle");

  return (
    <section className="space-y-4" aria-label={title} onFocusCapture={onShow} onPointerDownCapture={onShow}>
      <div>
        <h3 className="text-sm font-semibold">{title}</h3>
        <p className="text-sm text-muted-foreground">{t(kind === "hook" ? "editor.cards.hookHelp" : "editor.cards.followHelp")}</p>
      </div>
      {templateId && missing.length > 0 && (
        <p className="text-[13px] text-muted-foreground" role="status">
          {t("editor.cards.fillIn")}
        </p>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label={title}>
        <Choice active={templateId === null} disabled={disabled} onClick={() => commit({ templateId: null, fields: {} })}>
          {t("editor.cards.none")}
        </Choice>
        {templatesOf(kind).map((option) => (
          <Choice key={option.id} active={templateId === option.id} disabled={disabled} onClick={() => commit({ templateId: option.id, fields: templateId === option.id ? fields : {}, seconds })}>
            {t(option.label)}
          </Choice>
        ))}
      </div>

      {tpl && (
        <div className="space-y-4">
          <p className="text-sm text-muted-foreground">{t(tpl.hint)}</p>
          <div className="grid gap-3 md:max-w-md">
            {tpl.fields.map((field) => {
              const id = `card-${kind}-${field.key}`;
              return (
                <div key={field.key} className="grid gap-1.5">
                  <Label htmlFor={id}>
                    {t(field.label)}
                    {field.required && <span className="ms-1 text-xs text-muted-foreground">({t("editor.cards.required")})</span>}
                  </Label>
                  <Input id={id} value={fields[field.key] ?? ""} maxLength={FIELD_MAX_CHARS} disabled={disabled} placeholder={t(field.placeholder)} onChange={(e) => commit({ templateId: tpl.id, fields: { ...fields, [field.key]: e.target.value }, seconds })} />
                </div>
              );
            })}
          </div>
          <div className="space-y-2 md:max-w-md">
            <div className="text-sm">{t("editor.cards.length", { sec: round1(shown) })}</div>
            <Slider min={1} max={Math.max(1, longest)} step={0.5} value={[shown]} disabled={disabled} aria-label={t("editor.cards.length", { sec: round1(shown) })} onValueChange={([v]) => commit({ templateId: tpl.id, fields, seconds: v })} />
          </div>
          <Button type="button" size="sm" variant="ghost" disabled={disabled} onClick={() => commit({ templateId: null, fields: {} })}>
            <X className="size-4" /> {t("editor.cards.remove")}
          </Button>
        </div>
      )}
    </section>
  );
}

function Choice({ active, disabled, onClick, children }: { active: boolean; disabled?: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      disabled={disabled}
      aria-pressed={active}
      onClick={onClick}
      className={cn(
        "inline-flex items-center rounded-full border px-3 py-1.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        active ? "border-primary bg-primary/10 font-medium text-primary" : "border-border hover:border-primary/50",
      )}
    >
      {children}
    </button>
  );
}
