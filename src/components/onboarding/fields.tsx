"use client";

import { Check, ChevronDown, Plus, Sparkles, X } from "lucide-react";
import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

/**
 * Tap-to-select chips that post as repeated `name` fields, with an optional "add your own" box.
 * Pass `selected` and `onSelectedChange` to let the parent own the selection (so it can react to it
 * or add to it); without them the picker keeps its own.
 */
export function ChipPicker({
  name,
  options,
  defaultSelected = [],
  allowCustom = true,
  selected: controlled,
  onSelectedChange,
}: {
  name: string;
  options: string[];
  defaultSelected?: string[];
  allowCustom?: boolean;
  selected?: string[];
  onSelectedChange?: (selected: string[]) => void;
}) {
  const t = useT();
  // Chips already saved but not in the suggestions (the owner's own) stay visible and selected.
  const [extra, setExtra] = useState<string[]>(() => defaultSelected.filter((s) => !options.includes(s)));
  const [own, setOwn] = useState<string[]>(defaultSelected);
  const [draft, setDraft] = useState("");
  const all = [...options, ...extra];
  const selected = controlled ?? own;
  const select = (next: string[]) => {
    if (controlled === undefined) setOwn(next);
    onSelectedChange?.(next);
  };

  const toggle = (value: string) => select(selected.includes(value) ? selected.filter((x) => x !== value) : [...selected, value]);
  const addDraft = () => {
    const value = draft.trim().slice(0, 120);
    if (!value) return;
    if (!all.includes(value)) setExtra((e) => [...e, value]);
    if (!selected.includes(value)) select([...selected, value]);
    setDraft("");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2.5">
        {all.map((value) => {
          const on = selected.includes(value);
          return (
            <button
              key={value}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(value)}
              className={cn(
                "flex min-h-11 items-center gap-2 rounded-full border-[1.5px] px-[18px] py-2 text-[15px] transition-colors",
                on ? "border-primary bg-primary/10 font-semibold text-primary" : "border-border bg-card text-muted-foreground hover:border-foreground/30 hover:text-foreground",
              )}
            >
              {on && <Check className="size-4 shrink-0" strokeWidth={3} />}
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
            className="h-11 rounded-full px-5 text-[15px]"
          />
          <Button type="button" variant="outline" onClick={addDraft} className="h-11 shrink-0 gap-1.5 rounded-full px-5 text-[15px]">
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

/** Options that go with what was already picked; tapping one adds it to the selection. Nothing renders until there are some. */
export function SuggestionRow({ items, onPick }: { items: string[]; onPick: (value: string) => void }) {
  const t = useT();
  if (!items.length) return null;
  return (
    <div className="space-y-2" role="group" aria-label={t("onboarding.offering.suggested")}>
      <div className="flex items-center gap-1.5 text-sm font-medium text-muted-foreground">
        <Sparkles className="size-4 text-primary" /> {t("onboarding.offering.suggested")}
      </div>
      <div className="flex flex-wrap gap-2.5">
        {items.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => onPick(value)}
            className="flex min-h-11 items-center gap-2 rounded-full border-[1.5px] border-dashed border-primary/50 bg-primary/5 px-[18px] py-2 text-[15px] text-primary transition-colors hover:bg-primary/10"
          >
            <Plus className="size-4 shrink-0" />
            {value}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A large radio card; the radio posts under `name`. */
export function ChoiceCard({ name, value, checked, onChange, children, className }: { name: string; value: string; checked: boolean; onChange: () => void; children: ReactNode; className?: string }) {
  return (
    <label
      className={cn(
        "flex cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] p-4 text-left transition-colors",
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
    <div role="alert" className="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive">
      <X className="mt-0.5 size-4 shrink-0" /> {message}
    </div>
  );
}

export function SectionLabel({ children, hint }: { children: ReactNode; hint?: ReactNode }) {
  return (
    <div className="space-y-0.5">
      <div className="text-base font-semibold">{children}</div>
      {hint && <div className="text-sm text-muted-foreground">{hint}</div>}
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
    <div className={cn("overflow-hidden rounded-3xl border-[1.5px] transition-colors", open ? "border-primary/25 bg-background" : "border-border")}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={cn("flex w-full items-center justify-between gap-4 px-5 py-4 text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50", open && "bg-accent")}
      >
        <span className="flex items-center gap-3.5">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-card text-primary">
            <Sparkles className="size-5" />
          </span>
          <span className="space-y-0.5">
            <span className="block text-base font-semibold">
              {t("onboarding.extra.title")} <span className="font-normal text-muted-foreground">({t("common.optional")})</span>
            </span>
            <span className="block text-sm text-muted-foreground">{t("onboarding.extra.hint")}</span>
          </span>
        </span>
        <ChevronDown className={cn("size-5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      <div hidden={!open} className="space-y-4 p-5">
        {children}
      </div>
    </div>
  );
}
