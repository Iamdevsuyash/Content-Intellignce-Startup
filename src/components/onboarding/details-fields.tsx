"use client";

import { Plus, ShieldCheck, Trash2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n/client";
import { WEEKDAYS, type OpeningHours, type Weekday } from "@/lib/types";
import { cn } from "@/lib/utils";
import { SectionLabel } from "./fields";

/* Form fields shared by the onboarding steps and Settings → Contact, hours & doctors. They post the
   field names `@/lib/onboarding/steps` parses (hours, doctorName, …). */

const PRESETS: { key: "presetWeek" | "presetEvening" | "presetAll"; hours: OpeningHours }[] = [
  { key: "presetWeek", hours: { days: ["mon", "tue", "wed", "thu", "fri", "sat"], open: "10:00", close: "19:00" } },
  { key: "presetEvening", hours: { days: ["mon", "tue", "wed", "thu", "fri", "sat"], open: "17:00", close: "21:00" } },
  { key: "presetAll", hours: { days: [...WEEKDAYS], open: "09:00", close: "21:00" } },
];

/** Opening hours: presets, day toggles and times per row. Posts one `hours` field per row. */
export function HoursEditor({ defaultHours }: { defaultHours: OpeningHours[] }) {
  const t = useT();
  const [hours, setHours] = useState<OpeningHours[]>(defaultHours);
  const update = (i: number, patch: Partial<OpeningHours>) => setHours((rows) => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const toggleDay = (i: number, day: Weekday) =>
    update(i, { days: hours[i].days.includes(day) ? hours[i].days.filter((d) => d !== day) : WEEKDAYS.filter((d) => d === day || hours[i].days.includes(d)) });

  return (
    <div className="space-y-3">
      <SectionLabel hint={t("onboarding.contact.hoursHint")}>{t("onboarding.contact.hours")}</SectionLabel>
      <div className="flex flex-wrap gap-2">
        {PRESETS.map((p) => (
          <button key={p.key} type="button" onClick={() => setHours([{ ...p.hours, days: [...p.hours.days] }])} className="rounded-full border border-border px-3.5 py-2 text-sm text-muted-foreground transition-colors hover:border-primary hover:text-primary">
            {t(`onboarding.contact.${p.key}`)}
          </button>
        ))}
      </div>
      {hours.map((row, i) => (
        <div key={i} className="space-y-4 rounded-2xl border border-border p-4">
          <div className="flex flex-wrap gap-1.5" role="group">
            {WEEKDAYS.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={row.days.includes(d)}
                onClick={() => toggleDay(i, d)}
                className={cn("min-h-11 min-w-12 rounded-full border px-3 py-2 text-sm font-medium transition-colors", row.days.includes(d) ? "border-primary bg-primary/10 font-medium text-primary" : "border-border text-muted-foreground")}
              >
                {t(`days.${d}`)}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <div className="space-y-1">
              <Label className="text-sm text-muted-foreground">{t("onboarding.contact.open")}</Label>
              <Input type="time" value={row.open} onChange={(e) => update(i, { open: e.target.value })} className="h-11 w-40 text-base" />
            </div>
            <div className="space-y-1">
              <Label className="text-sm text-muted-foreground">{t("onboarding.contact.close")}</Label>
              <Input type="time" value={row.close} onChange={(e) => update(i, { close: e.target.value })} className="h-11 w-40 text-base" />
            </div>
            <Button type="button" variant="ghost" onClick={() => setHours((rows) => rows.filter((_, j) => j !== i))} aria-label={t("common.remove")} className="h-11 gap-1.5 text-muted-foreground">
              <Trash2 className="size-4" /> {t("common.remove")}
            </Button>
          </div>
          <input type="hidden" name="hours" value={`${row.days.join(",")}|${row.open}|${row.close}`} />
        </div>
      ))}
      <Button type="button" variant="outline" onClick={() => setHours((rows) => [...rows, { days: ["mon", "tue", "wed", "thu", "fri", "sat"], open: "10:00", close: "19:00" }])} className="h-10 gap-1.5">
        <Plus className="size-4" /> {t("onboarding.contact.addHours")}
      </Button>
    </div>
  );
}

export interface DoctorDefault {
  /** Id of the saved doctor, posted back so the same person is kept. */
  id?: string;
  name: string;
  qualification: string;
  registrationNo: string;
  showOnPosts: boolean;
}

interface Row {
  key: number;
  id: string;
  name: string;
  qualification: string;
  registrationNo: string;
  show: boolean;
}

const blank = (key: number): Row => ({ key, id: "", name: "", qualification: "", registrationNo: "", show: true });

/** One card per doctor. Posts parallel `doctorName` / `doctorQualification` / `doctorRegistration` / `doctorShow` fields. */
export function DoctorRows({ defaults, minimum = 1 }: { defaults: DoctorDefault[]; /** Rows that cannot be removed. */ minimum?: number }) {
  const t = useT();
  // Rows carry a stable key; `next` hands out new ones (state, not a ref, so rendering stays pure).
  const [{ rows }, setList] = useState<{ rows: Row[]; next: number }>(() => {
    const start = defaults.length ? defaults.map((d, key) => ({ key, id: d.id ?? "", name: d.name, qualification: d.qualification, registrationNo: d.registrationNo, show: d.showOnPosts })) : minimum > 0 ? [blank(0)] : [];
    return { rows: start, next: start.length };
  });
  const patch = (key: number, p: Partial<Row>) => setList((l) => ({ ...l, rows: l.rows.map((x) => (x.key === key ? { ...x, ...p } : x)) }));
  const add = () => setList((l) => ({ rows: [...l.rows, blank(l.next)], next: l.next + 1 }));
  const remove = (key: number) => setList((l) => ({ ...l, rows: l.rows.filter((x) => x.key !== key) }));

  return (
    <div className="space-y-4">
      {rows.map((row) => (
        <div key={row.key} className="space-y-4 rounded-3xl border-[1.5px] border-border p-5">
          <div className="space-y-2">
            <Label htmlFor={`doctor-name-${row.key}`} className="text-[15px] font-semibold">{t("onboarding.doctors.name")}</Label>
            <Input id={`doctor-name-${row.key}`} name="doctorName" value={row.name} onChange={(e) => patch(row.key, { name: e.target.value })} placeholder={t("onboarding.doctors.namePlaceholder")} maxLength={120} className="h-12 px-5 text-base" />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor={`doctor-qual-${row.key}`} className="text-[15px] font-semibold">{t("onboarding.doctors.qualification")}</Label>
              <Input id={`doctor-qual-${row.key}`} name="doctorQualification" value={row.qualification} onChange={(e) => patch(row.key, { qualification: e.target.value })} placeholder={t("onboarding.doctors.qualificationPlaceholder")} maxLength={160} className="h-12 px-5 text-base" />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`doctor-reg-${row.key}`} className="text-[15px] font-semibold">{t("onboarding.doctors.registration")}</Label>
              <Input id={`doctor-reg-${row.key}`} name="doctorRegistration" value={row.registrationNo} onChange={(e) => patch(row.key, { registrationNo: e.target.value })} placeholder={t("onboarding.doctors.registrationPlaceholder")} maxLength={60} className="h-12 px-5 text-base" />
            </div>
          </div>
          <input type="hidden" name="doctorId" value={row.id} />
          <input type="hidden" name="doctorShow" value={row.show ? "1" : "0"} />
          <div className="flex items-center justify-between gap-3">
            <label className="flex cursor-pointer items-center gap-2.5 text-[15px]">
              <input type="checkbox" checked={row.show} onChange={(e) => patch(row.key, { show: e.target.checked })} className="size-5 accent-[var(--primary)]" />
              {t("onboarding.doctors.showOnPosts")}
            </label>
            {rows.length > minimum && (
              <Button type="button" variant="ghost" onClick={() => remove(row.key)} className="h-11 gap-1.5 px-4 text-muted-foreground">
                <Trash2 className="size-4" /> {t("onboarding.doctors.removeDoctor")}
              </Button>
            )}
          </div>
        </div>
      ))}
      <Button type="button" variant="outline" onClick={add} className="h-11 gap-1.5 px-5 text-[15px]">
        <Plus className="size-4" /> {t("onboarding.doctors.addDoctor")}
      </Button>
    </div>
  );
}

/** The two switches the advertising rules call for, with the rules in plain words when `showRules`. */
export function ComplianceFields({ aiMark, doctorFooter, showRules = true }: { aiMark: boolean; doctorFooter: boolean; showRules?: boolean }) {
  const t = useT();
  return (
    <div className="space-y-4 rounded-3xl border-[1.5px] border-primary/30 bg-primary/5 p-5">
      <div className="flex items-center gap-2 text-base font-semibold">
        <ShieldCheck className="size-5 text-primary" /> {t("onboarding.doctors.rulesTitle")}
      </div>
      {showRules && <p className="text-sm leading-relaxed text-muted-foreground">{t("onboarding.doctors.rulesBody")}</p>}
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" name="doctorFooter" defaultChecked={doctorFooter} className="mt-1 size-5 accent-[var(--primary)]" />
        <span>
          <span className="block text-[15px] font-medium">{t("onboarding.doctors.doctorFooter")}</span>
          <span className="block text-sm text-muted-foreground">{t("onboarding.doctors.doctorFooterHint")}</span>
        </span>
      </label>
      <label className="flex cursor-pointer items-start gap-3">
        <input type="checkbox" name="aiMark" defaultChecked={aiMark} className="mt-1 size-5 accent-[var(--primary)]" />
        <span>
          <span className="block text-[15px] font-medium">{t("onboarding.doctors.aiMark")}</span>
          <span className="block text-sm text-muted-foreground">{t("onboarding.doctors.aiMarkHint")}</span>
        </span>
      </label>
    </div>
  );
}
