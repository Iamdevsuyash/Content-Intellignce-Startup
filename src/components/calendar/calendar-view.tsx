"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, ChevronLeft, ChevronRight, Plus, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { EmptyState } from "@/components/shared/empty-state";
import { PlatformIcon } from "@/components/shared/badges";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useLocalStorage } from "@/hooks/use-local-storage";
import { CALENDAR_STATUSES, PLATFORM_META, STATUS_META, type CalendarItem, type CalendarStatus, type Platform } from "@/lib/types";
import { cn } from "@/lib/utils";
import { addDays, addMonths, monthLabel, shortDate, startOfMonth, startOfWeek } from "./date-utils";
import { ItemEditor } from "./item-editor";
import { MonthGrid } from "./month-grid";
import { StrategyDialog } from "./strategy-dialog";
import { WeekView } from "./week-view";

const STORAGE_KEY = "sitare.calendar.items";

/** Local overrides persisted in the browser so demo edits survive reloads. */
interface LocalOverrides {
  items: CalendarItem[];
  deleted: string[];
}
const EMPTY_OVERRIDES: LocalOverrides = { items: [], deleted: [] };

interface Props {
  initialItems: CalendarItem[];
  today: string;
  platforms: Platform[];
  workspaceId: string;
}

async function apiUpsert(items: CalendarItem[]) {
  const res = await fetch("/api/calendar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(items.length === 1 ? items[0] : items) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not save");
}
async function apiDelete(id: string) {
  const res = await fetch("/api/calendar", { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not delete");
}

/** Server items minus local deletions, with local edits winning for matching ids. */
function merge(server: CalendarItem[], local: LocalOverrides) {
  const deleted = new Set(local.deleted);
  const map = new Map(server.filter((i) => !deleted.has(i.id)).map((i) => [i.id, i]));
  local.items.forEach((i) => map.set(i.id, i));
  return [...map.values()];
}

export function CalendarView({ initialItems, today, platforms, workspaceId }: Props) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [local, setLocal] = useLocalStorage<LocalOverrides>(STORAGE_KEY, EMPTY_OVERRIDES);
  const items = useMemo(() => merge(initialItems, local ?? EMPTY_OVERRIDES), [initialItems, local]);

  const [view, setView] = useState<"month" | "week">("month");
  const [monthStart, setMonthStart] = useState(startOfMonth(today));
  const [weekAnchor, setWeekAnchor] = useState(today);
  const [statusFilter, setStatusFilter] = useState<CalendarStatus | null>(null);
  const [platformFilter, setPlatformFilter] = useState<Platform | null>(null);
  const [editing, setEditing] = useState<{ item: CalendarItem; isNew: boolean } | null>(null);
  const [strategyOpen, setStrategyOpen] = useState(() => searchParams.get("generate") === "1");

  // Clean the ?generate=1 flag from the URL once it has been consumed.
  useEffect(() => {
    if (searchParams.get("generate") === "1") router.replace("/calendar");
  }, [searchParams, router]);

  const filtered = useMemo(() => items.filter((i) => (!statusFilter || i.status === statusFilter) && (!platformFilter || i.platform === platformFilter)), [items, statusFilter, platformFilter]);
  const itemsByDate = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    filtered.forEach((i) => map.set(i.date, [...(map.get(i.date) ?? []), i]));
    map.forEach((list) => list.sort((a, b) => (a.time ?? "99").localeCompare(b.time ?? "99")));
    return map;
  }, [filtered]);
  const counts = useMemo(() => {
    const c = Object.fromEntries(CALENDAR_STATUSES.map((s) => [s, 0])) as Record<CalendarStatus, number>;
    items.forEach((i) => (c[i.status] += 1));
    return c;
  }, [items]);
  const upcoming = useMemo(() => items.filter((i) => i.date >= today && i.status !== "published").length, [items, today]);

  const upsert = useCallback(
    async (next: CalendarItem[], successMsg?: string) => {
      const stamped = next.map((i) => ({ ...i, workspaceId }));
      let snapshot: LocalOverrides = EMPTY_OVERRIDES;
      setLocal((prev) => {
        snapshot = prev ?? EMPTY_OVERRIDES;
        const map = new Map(snapshot.items.map((i) => [i.id, i]));
        stamped.forEach((i) => map.set(i.id, i));
        const ids = new Set(stamped.map((i) => i.id));
        return { items: [...map.values()], deleted: snapshot.deleted.filter((id) => !ids.has(id)) };
      });
      try {
        await apiUpsert(stamped);
        if (successMsg) toast.success(successMsg);
      } catch (err) {
        setLocal(snapshot);
        toast.error(err instanceof Error ? err.message : "Could not save");
        throw err;
      }
    },
    [setLocal, workspaceId],
  );

  const remove = useCallback(
    async (id: string) => {
      let snapshot: LocalOverrides = EMPTY_OVERRIDES;
      setLocal((prev) => {
        snapshot = prev ?? EMPTY_OVERRIDES;
        return { items: snapshot.items.filter((i) => i.id !== id), deleted: snapshot.deleted.includes(id) ? snapshot.deleted : [...snapshot.deleted, id] };
      });
      try {
        await apiDelete(id);
        toast.success("Removed from calendar");
      } catch (err) {
        setLocal(snapshot);
        toast.error(err instanceof Error ? err.message : "Could not delete");
        throw err;
      }
    },
    [setLocal],
  );

  const move = useCallback(
    (id: string, date: string) => {
      const item = items.find((i) => i.id === id);
      if (!item || item.date === date) return;
      void upsert([{ ...item, date }], `Moved to ${shortDate(date)}`).catch(() => undefined);
    },
    [items, upsert],
  );

  const newItem = (date: string): CalendarItem => ({
    id: `cal_${Date.now()}`,
    workspaceId,
    title: "",
    date,
    time: "19:00",
    platform: platforms[0] ?? "instagram",
    format: "reel",
    category: "educational",
    status: "idea",
    source: "manual",
  });

  const goPrev = () => (view === "month" ? setMonthStart((m) => addMonths(m, -1)) : setWeekAnchor((w) => addDays(w, -7)));
  const goNext = () => (view === "month" ? setMonthStart((m) => addMonths(m, 1)) : setWeekAnchor((w) => addDays(w, 7)));
  const goToday = () => {
    setMonthStart(startOfMonth(today));
    setWeekAnchor(today);
  };
  const rangeLabel = view === "month" ? monthLabel(monthStart) : `${shortDate(startOfWeek(weekAnchor))} – ${shortDate(addDays(startOfWeek(weekAnchor), 6))}`;

  return (
    <div className="space-y-5">
      <PageHeader
        title="AI Content Calendar"
        description={`${upcoming} upcoming post${upcoming === 1 ? "" : "s"} planned. Drag to reschedule, click to edit, or let the strategist fill your month.`}
        actions={
          <>
            <Button variant="outline" onClick={() => setEditing({ item: newItem(today), isNew: true })} className="gap-1.5">
              <Plus className="size-4" />
              Add idea
            </Button>
            <Button onClick={() => setStrategyOpen(true)} className="gap-1.5">
              <Sparkles className="size-4" />
              Generate monthly strategy
            </Button>
          </>
        }
      />

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {CALENDAR_STATUSES.map((s) => {
          const on = statusFilter === s;
          return (
            <button
              key={s}
              type="button"
              onClick={() => setStatusFilter(on ? null : s)}
              aria-pressed={on}
              className={cn("flex items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-colors", on ? "border-primary/50 bg-primary/10" : "border-border bg-card hover:bg-accent/50")}
            >
              <div>
                <div className="flex items-center gap-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  <span className="size-1.5 rounded-full" style={{ background: STATUS_META[s].color }} />
                  {STATUS_META[s].label}
                </div>
                <div className="text-xl font-semibold tabular">{counts[s]}</div>
              </div>
              {s !== "published" && <ChevronRight className="size-3.5 text-muted-foreground/50" />}
            </button>
          );
        })}
      </div>

      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1.5">
          <Button variant="ghost" size="icon-sm" onClick={goPrev} aria-label="Previous">
            <ChevronLeft className="size-4" />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={goNext} aria-label="Next">
            <ChevronRight className="size-4" />
          </Button>
          <Button variant="outline" size="sm" onClick={goToday}>
            Today
          </Button>
          <span className="ml-2 text-sm font-semibold tracking-tight">{rangeLabel}</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            {platforms.map((p) => {
              const on = platformFilter === p;
              return (
                <button key={p} type="button" onClick={() => setPlatformFilter(on ? null : p)} aria-pressed={on} title={PLATFORM_META[p].label} className={cn("rounded-md border p-1.5 transition-colors", on ? "border-primary/50 bg-primary/10" : "border-border text-muted-foreground hover:text-foreground")} style={on ? { color: PLATFORM_META[p].color } : undefined}>
                  <PlatformIcon platform={p} className="size-4" />
                </button>
              );
            })}
          </div>
          <Tabs value={view} onValueChange={(v) => setView(v as "month" | "week")}>
            <TabsList>
              <TabsTrigger value="month">Month</TabsTrigger>
              <TabsTrigger value="week">Week</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
      </div>

      {items.length === 0 ? (
        <EmptyState
          icon={CalendarDays}
          title="Your calendar is empty"
          description="Add an idea manually or generate a full 30-day plan tailored to your best-performing content."
          action={
            <Button onClick={() => setStrategyOpen(true)} className="gap-1.5">
              <Sparkles className="size-4" />
              Generate monthly strategy
            </Button>
          }
        />
      ) : view === "month" ? (
        <MonthGrid monthStart={monthStart} today={today} itemsByDate={itemsByDate} onItemClick={(item) => setEditing({ item, isNew: false })} onDayClick={(date) => setEditing({ item: newItem(date), isNew: true })} onMove={move} />
      ) : (
        <WeekView anchor={weekAnchor} today={today} itemsByDate={itemsByDate} onItemClick={(item) => setEditing({ item, isNew: false })} onDayClick={(date) => setEditing({ item: newItem(date), isNew: true })} onMove={move} />
      )}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground">
        {CALENDAR_STATUSES.map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className="size-2 rounded-full" style={{ background: STATUS_META[s].color }} />
            {STATUS_META[s].label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="size-3 text-primary" />
          AI suggested
        </span>
      </div>

      <ItemEditor
        item={editing?.item ?? null}
        isNew={editing?.isNew ?? false}
        platforms={platforms}
        onOpenChange={(o) => !o && setEditing(null)}
        onSave={(item) => upsert([item], editing?.isNew ? "Added to calendar" : "Saved")}
        onDelete={remove}
      />
      <StrategyDialog open={strategyOpen} onOpenChange={setStrategyOpen} today={today} platforms={platforms} onAddAll={(list) => upsert(list, `${list.length} posts added to your calendar`)} />
    </div>
  );
}
