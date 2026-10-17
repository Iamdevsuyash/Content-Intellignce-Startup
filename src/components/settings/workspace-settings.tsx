"use client";

import { useActionState, useEffect, useState } from "react";
import Link from "next/link";
import { Ban, Lock, Save } from "lucide-react";
import { toast } from "sonner";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { PlatformBadge } from "@/components/shared/badges";
import { SectionCard } from "@/components/shared/section-card";
import { SettingsPane, useSettingsSection } from "./settings-layout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SPEECH_VOICES } from "@/lib/ai/speech/voices";
import { updateWorkspaceProfileAction, type ProfileActionResult } from "@/lib/workspace/actions";
import { BRAND_FONTS, CONTENT_LANGUAGES, INDUSTRIES, TONES, type Asset, type Workspace } from "@/lib/types";
import { cn } from "@/lib/utils";

const SELECT_CLASS =
  "flex h-11 w-full rounded-xl border border-input bg-background px-4 py-1 text-[15px] shadow-sm transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60";

const COLOR_SLOTS = [
  { label: "Primary", fallback: "#6d5dfc" },
  { label: "Secondary", fallback: "#ffffff" },
  { label: "Accent", fallback: "#f59e0b" },
];

const initialState: ProfileActionResult = {};

interface WorkspaceSettingsProps {
  workspace: Workspace;
  /** Logo-type assets the owner can choose from. */
  logos: Asset[];
  /** When set, the form is read-only and this explains why. */
  lockedReason?: string;
}

export function WorkspaceSettings({ workspace, logos, lockedReason }: WorkspaceSettingsProps) {
  const [state, formAction, isPending] = useActionState(updateWorkspaceProfileAction, initialState);
  const readOnly = Boolean(lockedReason);
  const { brand } = workspace;

  useEffect(() => {
    if (state.success) toast.success("Workspace profile saved");
    else if (state.error) toast.error(state.error);
  }, [state]);

  const section = useSettingsSection().active;
  const [colors, setColors] = useState<string[]>(() => COLOR_SLOTS.map((slot, i) => brand.colors[i] ?? slot.fallback));
  const lock = readOnly ? (
    <span className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-2 py-1 text-xs text-muted-foreground">
      <Lock className="size-3" /> {lockedReason}
    </span>
  ) : undefined;

  return (
    <form action={formAction}>
      <fieldset disabled={readOnly || isPending} className="space-y-6">
        <SettingsPane id="profile">
          <SectionCard title="Business profile" description="Who you are, what you offer and who you serve. Every recommendation and post uses it." actions={lock}>
            <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Business name" name="name" defaultValue={workspace.name} required />
            <Field label="Handle" name="handle" defaultValue={workspace.handle} />
            <div className="space-y-1.5">
              <Label htmlFor="industry">Industry</Label>
              <select id="industry" name="industry" defaultValue={workspace.industry} className={SELECT_CLASS}>
                {INDUSTRIES.map((i) => (
                  <option key={i.value} value={i.value}>
                    {i.label}
                  </option>
                ))}
              </select>
            </div>
            <Field label="Location" name="location" defaultValue={workspace.location} required />
            <Area className="sm:col-span-2" label="Description" name="description" defaultValue={workspace.description} rows={2} />
            <Area
              label="Services / products"
              name="services"
              hint="One per line"
              defaultValue={brand.services.join("\n")}
              rows={4}
            />
            <Area label="Goals" name="goals" hint="One per line" defaultValue={brand.goals.join("\n")} rows={4} />
            <Area label="Target audience" name="targetAudience" defaultValue={brand.targetAudience} rows={2} />
            <Area label="What makes you different (USP)" name="usp" defaultValue={brand.usp} rows={2} />
          </div>
          </SectionCard>
        </SettingsPane>
        <SettingsPane id="brand">
          <SectionCard title="Brand look" description="Colours, logo, fonts and tone, so every post looks like yours." actions={lock}>
            <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="tone">Default tone</Label>
              <select id="tone" name="tone" defaultValue={brand.tone} className={`${SELECT_CLASS} capitalize`}>
                {TONES.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
            <LanguageSelect defaultValue={brand.language} />
            <div className="space-y-1.5">
              <Label htmlFor="voice">Video voice</Label>
              <select id="voice" name="voice" defaultValue={brand.voice} className={SELECT_CLASS}>
                <option value="">Match the tone</option>
                {SPEECH_VOICES.map((v) => (
                  <option key={v.name} value={v.name}>
                    {v.name} ({v.style})
                  </option>
                ))}
              </select>
              <p className="text-[13px] text-muted-foreground">Narrates your videos. “Match the tone” picks a voice that suits the default tone.</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="musicEnabled">Background music</Label>
              <label className="flex min-h-11 items-center gap-3 text-[15px]">
                <input id="musicEnabled" name="musicEnabled" type="checkbox" defaultChecked={brand.musicEnabled} className="size-5 rounded-md accent-[var(--primary)]" />
                Add a quiet music bed under the voice
              </label>
              <p className="text-[13px] text-muted-foreground">Needs a music provider; the music lowers whenever the voice speaks.</p>
            </div>
            <LogoPicker className="sm:col-span-2" logos={logos} defaultValue={brand.logoAssetId} readOnly={readOnly} />
            <FontSelect label="Heading font" name="headingFont" defaultValue={brand.headingFont} />
            <FontSelect label="Body font" name="bodyFont" defaultValue={brand.bodyFont} />
            <div className="space-y-3 sm:col-span-2">
              <Label>Brand colours</Label>
              <div className="flex flex-wrap gap-3">
                {COLOR_SLOTS.map((slot, i) => (
                  <ColorInput key={slot.label} label={slot.label} value={colors[i]} onChange={(v) => setColors((cs) => cs.map((x, j) => (j === i ? v : x)))} />
                ))}
              </div>
              <BrandPreview name={workspace.name} colors={colors} />
            </div>
            <Area
              className="sm:col-span-2"
              label="Brand guidelines"
              name="guidelines"
              hint="Dos and don'ts: claims to avoid, words to use, visual style"
              defaultValue={brand.guidelines}
              rows={3}
            />
            <div className="space-y-1.5 sm:col-span-2">
              <Label>Connected platforms</Label>
              <div className="flex flex-wrap gap-2">
                {workspace.platforms.map((p) => (
                  <PlatformBadge key={p} platform={p} />
                ))}
              </div>
            </div>
          </div>
          </SectionCard>
        </SettingsPane>

        {!readOnly && (
          <div hidden={section !== "profile" && section !== "brand"} className="sticky bottom-24 z-10 flex justify-end lg:bottom-6">
            <Button type="submit" size="lg" className="gap-2 shadow-xl shadow-primary/30">
              <Save className="size-4" />
              {isPending ? "Saving…" : "Save profile"}
            </Button>
          </div>
        )}
      </fieldset>
    </form>
  );
}

function Field({ label, name, defaultValue, required }: { label: string; name: string; defaultValue: string; required?: boolean }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input id={name} name={name} defaultValue={defaultValue} required={required} />
    </div>
  );
}

function Area({
  label,
  name,
  defaultValue,
  hint,
  rows,
  className,
}: {
  label: string;
  name: string;
  defaultValue: string;
  hint?: string;
  rows?: number;
  className?: string;
}) {
  return (
    <div className={`space-y-1.5 ${className ?? ""}`}>
      <Label htmlFor={name}>
        {label}
        {hint && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{hint}</span>}
      </Label>
      <Textarea id={name} name={name} defaultValue={defaultValue} rows={rows} />
    </div>
  );
}

function FontSelect({ label, name, defaultValue }: { label: string; name: string; defaultValue: string }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={name}>{label}</Label>
      <select id={name} name={name} defaultValue={defaultValue} className={SELECT_CLASS}>
        {BRAND_FONTS.map((f) => (
          <option key={f} value={f}>
            {f}
          </option>
        ))}
      </select>
    </div>
  );
}

function LogoPicker({
  logos,
  defaultValue,
  readOnly,
  className,
}: {
  logos: Asset[];
  defaultValue: string | null;
  readOnly: boolean;
  className?: string;
}) {
  // A logo deleted elsewhere falls back to "none" rather than pointing at a missing asset.
  const [value, setValue] = useState(logos.some((l) => l.id === defaultValue) ? defaultValue : null);
  return (
    <div className={cn("space-y-1.5", className)}>
      <Label>
        Logo
        <span className="ml-1.5 text-xs font-normal text-muted-foreground">
          {readOnly ? "Placed on generated posts" : <>Upload logos in <Link href="/assets" className="underline underline-offset-2">Brand Assets</Link></>}
        </span>
      </Label>
      <input type="hidden" name="logoAssetId" value={value ?? ""} />
      <div role="radiogroup" aria-label="Logo" className="flex flex-wrap gap-2">
        <LogoOption selected={value === null} onSelect={() => setValue(null)} label="No logo">
          <Ban className="size-5 text-muted-foreground" />
        </LogoOption>
        {logos.map((logo) => (
          <LogoOption key={logo.id} selected={value === logo.id} onSelect={() => setValue(logo.id)} label={logo.description || "Logo"}>
            <AssetThumb asset={logo} className="size-full" />
          </LogoOption>
        ))}
      </div>
    </div>
  );
}

function LogoOption({ selected, onSelect, label, children }: { selected: boolean; onSelect: () => void; label: string; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-label={label}
      title={label}
      onClick={onSelect}
      className={cn(
        "flex size-20 items-center justify-center overflow-hidden rounded-2xl border-2 transition-colors disabled:cursor-not-allowed",
        selected ? "border-primary" : "border-border/70 hover:border-primary/50",
      )}
    >
      {children}
    </button>
  );
}

function ColorInput({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex items-center gap-2.5 rounded-full border border-border bg-card px-3.5 py-2 text-sm">
      <input type="color" name="colors" value={value} onChange={(e) => onChange(e.target.value)} className="size-7 cursor-pointer rounded-full border-0 bg-transparent p-0" />
      <span className="font-medium">{label}</span>
      <span className="font-mono text-muted-foreground">{value}</span>
    </label>
  );
}

/** Black or white, whichever reads better on the colour. */
function readableOn(hex: string): string {
  const n = Number.parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#10201d" : "#ffffff";
}

/** A small stand-in for a post, so the colours can be judged as they are picked. */
function BrandPreview({ name, colors }: { name: string; colors: string[] }) {
  const [primary, , accent] = colors;
  return (
    <div className="relative flex min-h-36 flex-col justify-between overflow-hidden rounded-3xl p-6" style={{ background: primary, color: readableOn(primary) }} aria-hidden>
      <span className="text-sm font-semibold opacity-90">{name}</span>
      <span className="max-w-[16rem] text-2xl font-semibold leading-tight tracking-tight">Your posts will look like this</span>
      <span className="absolute bottom-5 right-5 size-12 rounded-full" style={{ background: accent }} />
    </div>
  );
}

/** The posts' language: English or Hindi; a value saved before this choice existed stays selectable. */
function LanguageSelect({ defaultValue }: { defaultValue: string }) {
  const match = CONTENT_LANGUAGES.find((l) => l.label.toLowerCase() === defaultValue.trim().toLowerCase());
  const known = Boolean(match);
  return (
    <div className="space-y-1.5">
      <Label htmlFor="language">Content language</Label>
      <select id="language" name="language" defaultValue={match?.label ?? defaultValue} className={SELECT_CLASS}>
        {CONTENT_LANGUAGES.map((l) => (
          <option key={l.code} value={l.label}>
            {l.label} ({l.nativeLabel})
          </option>
        ))}
        {!known && <option value={defaultValue}>{defaultValue}</option>}
      </select>
      <p className="text-[13px] text-muted-foreground">Posts are written in this language unless you pick another when creating one.</p>
    </div>
  );
}
