"use client";

import { useState } from "react";
import { ArrowRight, Loader2, Trash2 } from "lucide-react";
import { ScorePill, StatusBadge } from "@/components/shared/badges";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { CALENDAR_STATUSES, CATEGORY_META, CONTENT_CATEGORIES, CONTENT_FORMATS, FORMAT_META, PLATFORM_META, STATUS_META, type CalendarItem, type CalendarStatus, type ContentCategory, type ContentFormat, type Platform } from "@/lib/types";
import { longDate } from "./date-utils";

interface Props {
  item: CalendarItem | null;
  isNew: boolean;
  platforms: Platform[];
  onOpenChange: (open: boolean) => void;
  onSave: (item: CalendarItem) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

export function nextStatus(s: CalendarStatus): CalendarStatus | null {
  const i = CALENDAR_STATUSES.indexOf(s);
  return i >= 0 && i < CALENDAR_STATUSES.length - 1 ? CALENDAR_STATUSES[i + 1] : null;
}

export function ItemEditor({ item, isNew, platforms, onOpenChange, onSave, onDelete }: Props) {
  const [busy, setBusy] = useState(false);
  return (
    <Sheet open={Boolean(item)} onOpenChange={(o) => !busy && onOpenChange(o)}>
      <SheetContent side="right" className="flex w-full flex-col sm:max-w-md">
        {/* Keyed by item id so the form state resets whenever a different item is opened. */}
        {item && <EditorBody key={item.id} item={item} isNew={isNew} platforms={platforms} onOpenChange={onOpenChange} onSave={onSave} onDelete={onDelete} onBusyChange={setBusy} />}
      </SheetContent>
    </Sheet>
  );
}

interface BodyProps extends Omit<Props, "item"> {
  item: CalendarItem;
  onBusyChange: (busy: boolean) => void;
}

function EditorBody({ item, isNew, platforms, onOpenChange, onSave, onDelete, onBusyChange }: BodyProps) {
  const [draft, setDraft] = useState<CalendarItem>(item);
  const [busy, setBusyState] = useState<"save" | "delete" | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const setBusy = (b: "save" | "delete" | null) => {
    setBusyState(b);
    onBusyChange(b !== null);
  };

  const set = <K extends keyof CalendarItem>(key: K, value: CalendarItem[K]) => setDraft((d) => ({ ...d, [key]: value }));
  const valid = draft.title.trim().length > 0 && /^\d{4}-\d{2}-\d{2}$/.test(draft.date);
  const advance = nextStatus(draft.status);

  const save = async (override?: Partial<CalendarItem>) => {
    if (!valid) return;
    setBusy("save");
    try {
      await onSave({ ...draft, ...override, title: draft.title.trim(), time: draft.time || undefined, notes: draft.notes?.trim() || undefined });
      onOpenChange(false);
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("delete");
    try {
      await onDelete(draft.id);
      onOpenChange(false);
    } finally {
      setBusy(null);
    }
  };

  return (
    <>

            <SheetHeader>
              <SheetTitle>{isNew ? "New content idea" : "Edit content"}</SheetTitle>
              <SheetDescription className="flex items-center gap-2">
                <StatusBadge status={draft.status} />
                <span>{longDate(draft.date)}</span>
                {draft.predictedScore !== undefined && (
                  <span className="inline-flex items-center gap-1">
                    · predicted <ScorePill score={draft.predictedScore} />
                  </span>
                )}
              </SheetDescription>
            </SheetHeader>

            <div className="flex-1 space-y-4 overflow-y-auto px-4 scrollbar-thin">
              <div className="grid gap-1.5">
                <Label htmlFor="cal-title">Title</Label>
                <Input id="cal-title" value={draft.title} onChange={(e) => set("title", e.target.value)} placeholder="e.g. 3 signs your gums need attention" autoFocus={isNew} />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="cal-date">Date</Label>
                  <Input id="cal-date" type="date" value={draft.date} onChange={(e) => set("date", e.target.value)} />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="cal-time">Time</Label>
                  <Input id="cal-time" type="time" value={draft.time ?? ""} onChange={(e) => set("time", e.target.value || undefined)} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Platform</Label>
                  <Select value={draft.platform} onValueChange={(v) => set("platform", v as Platform)}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {(platforms.length ? platforms : (Object.keys(PLATFORM_META) as Platform[])).map((p) => (
                        <SelectItem key={p} value={p}>
                          {PLATFORM_META[p].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label>Format</Label>
                  <Select value={draft.format} onValueChange={(v) => set("format", v as ContentFormat)}>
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
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Category</Label>
                  <Select value={draft.category} onValueChange={(v) => set("category", v as ContentCategory)}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CONTENT_CATEGORIES.map((c) => (
                        <SelectItem key={c} value={c}>
                          {CATEGORY_META[c].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="grid gap-1.5">
                  <Label>Status</Label>
                  <Select value={draft.status} onValueChange={(v) => set("status", v as CalendarStatus)}>
                    <SelectTrigger className="w-full">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {CALENDAR_STATUSES.map((s) => (
                        <SelectItem key={s} value={s}>
                          <span className="inline-flex items-center gap-1.5">
                            <span className="size-1.5 rounded-full" style={{ background: STATUS_META[s].color }} />
                            {STATUS_META[s].label}
                          </span>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="flex items-center gap-1 text-[11px] text-muted-foreground">
                {CALENDAR_STATUSES.map((s, i) => (
                  <span key={s} className="inline-flex items-center gap-1">
                    <span className={s === draft.status ? "font-semibold text-foreground" : ""}>{STATUS_META[s].label}</span>
                    {i < CALENDAR_STATUSES.length - 1 && <ArrowRight className="size-3" />}
                  </span>
                ))}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="cal-notes">Notes / hook</Label>
                <Textarea id="cal-notes" rows={4} value={draft.notes ?? ""} onChange={(e) => set("notes", e.target.value)} placeholder="Hook, talking points, shot list…" />
              </div>
            </div>

            <SheetFooter className="flex-row flex-wrap gap-2 border-t border-border">
              {!isNew && (
                <>
                  {confirmDelete ? (
                    <Button variant="destructive" size="sm" onClick={remove} disabled={busy !== null} className="gap-1">
                      {busy === "delete" ? <Loader2 className="size-3.5 animate-spin" /> : <Trash2 className="size-3.5" />}
                      Confirm delete
                    </Button>
                  ) : (
                    <Button variant="ghost" size="sm" onClick={() => setConfirmDelete(true)} disabled={busy !== null} className="gap-1 text-destructive hover:text-destructive">
                      <Trash2 className="size-3.5" />
                      Delete
                    </Button>
                  )}
                </>
              )}
              <div className="ml-auto flex gap-2">
                {advance && (
                  <Button variant="secondary" size="sm" onClick={() => save({ status: advance })} disabled={!valid || busy !== null} className="gap-1">
                    Mark {STATUS_META[advance].label}
                    <ArrowRight className="size-3.5" />
                  </Button>
                )}
                <Button size="sm" onClick={() => save()} disabled={!valid || busy !== null} className="gap-1">
                  {busy === "save" && <Loader2 className="size-3.5 animate-spin" />}
                  {isNew ? "Add to calendar" : "Save"}
                </Button>
              </div>
            </SheetFooter>
    </>
  );
}
