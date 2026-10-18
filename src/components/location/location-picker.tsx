"use client";

/**
 * Service-area picker: PIN first → autofill state / district / city → locality chips → confirm the
 * city → customer languages (pre-selected from the state) → service radius.
 *
 * Used in onboarding (`name` mode: renders hidden inputs that the server action reads) and in
 * settings / the Trends banner (`onSave` mode: PUTs /api/workspace/location).
 */
import { Loader2, MapPin } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { MessageKey } from "@/lib/i18n";
import { useT } from "@/lib/i18n/client";
import { INDIAN_REGIONS } from "@/lib/trends/location/states";
import { cn } from "@/lib/utils";

export const LANGUAGE_LABELS: Record<string, string> = {
  en: "English",
  hi: "हिन्दी",
  mr: "मराठी",
  bn: "বাংলা",
  ta: "தமிழ்",
  te: "తెలుగు",
  kn: "ಕನ್ನಡ",
  ml: "മലയാളം",
  gu: "ગુજરાતી",
  pa: "ਪੰਜਾਬੀ",
  or: "ଓଡ଼ିଆ",
  as: "অসমীয়া",
  ur: "اردو",
};
const RADII = [3, 5, 10, 25, 50];
const STATES = Object.entries(INDIAN_REGIONS)
  .map(([name, code]) => ({ code, name: name.replace(/\b\p{L}/gu, (c) => c.toUpperCase()) }))
  .sort((a, b) => a.name.localeCompare(b.name));

const DEFAULT_LANGS: Record<string, string[]> = {
  "IN-MH": ["mr", "hi", "en"],
  "IN-WB": ["bn", "en", "hi"],
  "IN-TN": ["ta", "en"],
  "IN-KL": ["ml", "en"],
  "IN-KA": ["kn", "en"],
  "IN-GJ": ["gu", "hi", "en"],
  "IN-TG": ["te", "hi", "en"],
  "IN-AP": ["te", "en"],
  "IN-PB": ["pa", "hi", "en"],
};

export interface LocationValue {
  pincode: string;
  stateCode: string;
  city: string;
  district: string;
  locality: string;
  languages: string[];
  serviceRadiusKm: number;
  lat?: number;
  lng?: number;
}

export const EMPTY_LOCATION: LocationValue = { pincode: "", stateCode: "", city: "", district: "", locality: "", languages: [], serviceRadiusKm: 10 };

interface PincodeResponse {
  data?: {
    lookup: { pincode: string; stateCode: string; stateName: string; city?: string; district?: string; lat?: number; lng?: number; precision: string } | null;
    localities: string[];
    languages: string[];
  };
  error?: string;
}

interface Props {
  initial?: Partial<LocationValue>;
  /** Onboarding: render hidden inputs (loc_*) for the form action. */
  asFormFields?: boolean;
  /** Settings / banner: shows a save button. */
  onSave?: (value: LocationValue) => Promise<void>;
  saveLabel?: string;
  disabled?: boolean;
}

export function LocationPicker({ initial, asFormFields, onSave, saveLabel, disabled }: Props) {
  const t = useT();
  const [v, setV] = useState<LocationValue>({ ...EMPTY_LOCATION, ...initial });
  const [localities, setLocalities] = useState<string[]>([]);
  const [looking, setLooking] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<MessageKey | null>(null);
  const lastPin = useRef<string>("");
  const set = (patch: Partial<LocationValue>) => setV((p) => ({ ...p, ...patch }));

  useEffect(() => {
    const pin = v.pincode.trim();
    if (!/^[1-9]\d{5}$/.test(pin) || pin === lastPin.current) return;
    lastPin.current = pin;
    const ctrl = new AbortController();
    setLooking(true);
    setNote(null);
    fetch(`/api/location/pincode?pin=${pin}`, { signal: ctrl.signal })
      .then((r) => r.json() as Promise<PincodeResponse>)
      .then((json) => {
        if (!json.data?.lookup) {
          setNote("settings.area.pinNotFound");
          return;
        }
        const { lookup, localities: locs, languages } = json.data;
        setLocalities(locs);
        setV((p) => ({
          ...p,
          stateCode: lookup.stateCode,
          district: lookup.district ?? p.district,
          city: lookup.city ?? p.city,
          lat: lookup.lat,
          lng: lookup.lng,
          languages: p.languages.length ? p.languages : languages,
        }));
        if (lookup.precision !== "pin") setNote("settings.area.pinApprox");
      })
      .catch((e) => {
        if (e?.name !== "AbortError") setNote("settings.area.pinNotFound");
      })
      .finally(() => setLooking(false));
    return () => ctrl.abort();
  }, [v.pincode]);

  const toggleLang = (l: string) => set({ languages: v.languages.includes(l) ? v.languages.filter((x) => x !== l) : [...v.languages, l] });
  const stateName = STATES.find((s) => s.code === v.stateCode)?.name ?? "";
  const langOptions = [...new Set([...(DEFAULT_LANGS[v.stateCode] ?? ["hi", "en"]), ...Object.keys(LANGUAGE_LABELS)])];
  const valid = v.city.trim().length >= 2 && v.stateCode !== "";

  async function save() {
    if (!onSave || !valid) return;
    setSaving(true);
    try {
      await onSave(v);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("settings.area.saveError"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {asFormFields && (
        <>
          <input type="hidden" name="location" value={[v.city, stateName].filter(Boolean).join(", ") || "India"} />
          <input type="hidden" name="loc_pincode" value={v.pincode} />
          <input type="hidden" name="loc_stateCode" value={v.stateCode} />
          <input type="hidden" name="loc_city" value={v.city} />
          <input type="hidden" name="loc_district" value={v.district} />
          <input type="hidden" name="loc_locality" value={v.locality} />
          <input type="hidden" name="loc_radius" value={v.serviceRadiusKm} />
          <input type="hidden" name="loc_lat" value={v.lat ?? ""} />
          <input type="hidden" name="loc_lng" value={v.lng ?? ""} />
          {v.languages.map((l) => (
            <input key={l} type="hidden" name="loc_languages" value={l} />
          ))}
        </>
      )}

      <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
        <div className="space-y-2">
          <Label htmlFor="loc-pin">{t("settings.area.pin")}</Label>
          <div className="relative">
            <MapPin className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
            <Input id="loc-pin" inputMode="numeric" maxLength={6} placeholder="411038" value={v.pincode} onChange={(e) => set({ pincode: e.target.value.replace(/\D/g, "") })} className="pl-9" disabled={disabled} />
            {looking && <Loader2 className="absolute right-3 top-2.5 size-4 animate-spin text-muted-foreground" />}
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor="loc-city">{t("settings.area.city")}</Label>
          <Input id="loc-city" placeholder={t("settings.area.cityPlaceholder")} value={v.city} onChange={(e) => set({ city: e.target.value })} disabled={disabled} />
        </div>
      </div>
      {note && <p className="text-xs text-amber-600">{t(note)}</p>}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="loc-state">{t("settings.area.state")}</Label>
          <select
            id="loc-state"
            value={v.stateCode}
            onChange={(e) => set({ stateCode: e.target.value })}
            disabled={disabled}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
          >
            <option value="">{t("settings.area.selectState")}</option>
            {STATES.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="loc-locality">{t("settings.area.locality")}</Label>
          <Input id="loc-locality" placeholder={t("settings.area.localityPlaceholder")} value={v.locality} onChange={(e) => set({ locality: e.target.value })} disabled={disabled} />
        </div>
      </div>

      {localities.length > 0 && (
        <div className="flex flex-wrap gap-1.5" aria-label={t("settings.area.nearby")}>
          {localities.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => set({ locality: v.locality === l ? "" : l })}
              className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", v.locality === l ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-accent")}
              disabled={disabled}
            >
              {l}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-2">
        <Label>{t("settings.area.languages")}</Label>
        <div className="flex flex-wrap gap-1.5">
          {langOptions.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => toggleLang(l)}
              disabled={disabled}
              aria-pressed={v.languages.includes(l)}
              className={cn("rounded-full border px-2.5 py-1 text-xs transition-colors", v.languages.includes(l) ? "border-primary bg-primary/10 text-primary" : "border-border hover:bg-accent")}
            >
              {LANGUAGE_LABELS[l] ?? l}
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor="loc-radius">{t("settings.area.radius")}</Label>
        <select
          id="loc-radius"
          value={v.serviceRadiusKm}
          onChange={(e) => set({ serviceRadiusKm: Number(e.target.value) })}
          disabled={disabled}
          className="flex h-9 w-full max-w-[160px] rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-50"
        >
          {RADII.map((r) => (
            <option key={r} value={r}>
              {t("settings.area.km", { n: r })}
            </option>
          ))}
        </select>
      </div>

      {onSave && (
        <Button type="button" onClick={save} disabled={!valid || saving || disabled} className="gap-2">
          {saving && <Loader2 className="size-4 animate-spin" />}
          {saveLabel ?? t("settings.area.confirm")}
        </Button>
      )}
    </div>
  );
}

/** PUTs the picked area to the workspace and returns when it is saved. */
export async function saveWorkspaceLocation(v: LocationValue): Promise<void> {
  const res = await fetch("/api/workspace/location", {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      pincode: v.pincode || undefined,
      stateCode: v.stateCode || undefined,
      city: v.city,
      district: v.district || undefined,
      locality: v.locality || undefined,
      languages: v.languages.length ? v.languages : undefined,
      serviceRadiusKm: v.serviceRadiusKm,
      lat: v.lat,
      lng: v.lng,
    }),
  });
  const json = (await res.json()) as { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Request failed (${res.status})`);
}
