"use client";

import { ChevronDown, Plus, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/** Tap-to-select chips that post as repeated `name` fields, with an optional "add your own" box. */
export function ChipPicker({
  name,
  options,
  defaultSelected = [],
  allowCustom = true,
}: {
  name: string;
  options: string[];
  defaultSelected?: string[];
  allowCustom?: boolean;
}) {
  const t = useT();
  // Chips already saved but not in the suggestions (the owner's own) stay visible and selected.
  const [extra, setExtra] = useState<string[]>(() => defaultSelected.filter((s) => !options.includes(s)));
  const [selected, setSelected] = useState<string[]>(defaultSelected);
  const [draft, setDraft] = useState("");
  const all = [...options, ...extra];

  const toggle = (value: string) => setSelected((s) => (s.includes(value) ? s.filter((x) => x !== value) : [...s, value]));
  const addDraft = () => {
    const value = draft.trim().slice(0, 120);
    if (!value) return;
    if (!all.includes(value)) setExtra((e) => [...e, value]);
    setSelected((s) => (s.includes(value) ? s : [...s, value]));
    setDraft("");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        {all.map((value) => {
          const on = selected.includes(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(value)}
              className={cn(
                "rounded-full border px-3.5 py-2 text-sm transition-colors",
                on ? "border-primary bg-primary/10 font-medium text-primary" : "border-border text-muted-foreground hover:border-foreground/30 hover:text-foreground",
              )}
            >
              {value}
            </button>
          );
        })}
      </div>
      {allowCustom && (
        <div className="flex gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addDraft();
              }
            }}
            placeholder={t("onboarding.offering.addPlaceholder")}
            aria-label={t("onboarding.offering.addOwn")}
            maxLength={120}
          />
          <Button type="button" variant="outline" onClick={addDraft} className="shrink-0 gap-1.5">
            <Plus className="size-4" /> {t("common.add")}
          </Button>
        </div>
      )}
      {selected.map((value) => (
        <input key={value} type="hidden" name={name} value={value} />
      ))}
    </div>
  );
}

/** A large radio card; the radio posts under `name`. */
export function ChoiceCard({ name, value, checked, onChange, children, className }: { name: string; value: string; checked: boolean; onChange: () => void; children: ReactNode; className?: string }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-xl border p-4 text-left transition-colors",
        checked ? "border-primary bg-primary/10" : "border-border hover:border-foreground/30",
        className,
      )}
    >
      <input type="radio" name={name} value={value} checked={checked} onChange={onChange} className="sr-only" />
      {children}
    </label>
  );
}

export function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive">
      <X className="mt-0.5 size-4 shrink-0" /> {message}
    </div>
  );
}

export function SectionLabel({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <div className="text-sm font-semibold">{children}</div>
      {hint && <div className="text-xs text-muted-foreground">{hint}</div>}
    </div>
  );
}

/**
 * A collapsed "Additional Business Details (Optional)" block for the bottom of a step's form. The
 * fields stay mounted while it is closed, so anything already typed is still submitted.
 */
export function AdditionalDetails({ children }: { children: ReactNode }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <div className="rounded-xl border border-border">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="space-y-0.5">
          <span className="block text-sm font-semibold">
            {t("onboarding.extra.title")} <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
          </span>
          <span className="block text-xs text-muted-foreground">{t("onboarding.extra.hint")}</span>
        </span>
        <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      <div hidden={!open} className="space-y-4 border-t border-border p-4">
        {children}
      </div>
    </div>
  );
}
