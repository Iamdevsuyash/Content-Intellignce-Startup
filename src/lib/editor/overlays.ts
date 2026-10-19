/**
 * Placing the hook and the follow-up card on the finished video. Pure.
 *
 * The owner picks a template and fills its blanks; where it sits is automatic: the hook at the very start
 * (from the first frame, so it doubles as the cover), the follow-up card at the end. The plan stores
 * absolute times, so `fitOverlays` re-places them whenever the cut changes the video's length.
 */
import { MAX_MEME_IMAGES, memeById, missingMemeFields } from "./meme-templates";
import { templateById } from "./templates";
import { MAX_MEMES, planDuration, type EditPlan, type Overlay, type OverlayKind } from "./types";

const round3 = (n: number) => Math.round(n * 1000) / 1000;
/** The shortest a card stays on screen (the schema's own floor). */
export const MIN_OVERLAY_SEC = 0.5;
/** Ids of the two cards the editor manages; one of each kind at most. */
export const OVERLAY_IDS = { hook: "hook", followup: "followup" } as const;

/** The editor's card of this kind, if the plan has one. */
export function overlayOf(plan: Pick<EditPlan, "overlays">, kind: OverlayKind): Overlay | undefined {
  return plan.overlays.find((o) => o.kind === kind);
}

/** Longest a meme stays on screen, and the length it starts with. */
export const MEME_MAX_SEC = 6;
export const MEME_DEFAULT_SEC = 2.5;
const EPS = 0.001;

type Span = [start: number, end: number];

/** Where a meme goes: its own spot if free, else the nearest free gap that fits it, else a shorter stay in the biggest gap; null when no gap holds 0.5 s. */
function placeMeme(o: Overlay, total: number, taken: Span[]): Pick<Overlay, "startSec" | "durationSec"> | null {
  const want = round3(Math.max(MIN_OVERLAY_SEC, Math.min(o.durationSec, MEME_MAX_SEC, total)));
  const gaps: Span[] = [];
  let at = 0;
  for (const [from, to] of [...taken].sort((a, b) => a[0] - b[0])) {
    if (from - at >= MIN_OVERLAY_SEC - EPS) gaps.push([at, from]);
    at = Math.max(at, to);
  }
  if (total - at >= MIN_OVERLAY_SEC - EPS) gaps.push([at, total]);

  const within = (gap: Span, d: number) => round3(Math.min(Math.max(o.startSec, gap[0]), gap[1] - d));
  const roomy = gaps.filter(([from, to]) => to - from >= want - EPS);
  if (roomy.length) {
    const best = roomy.map((g) => within(g, want)).sort((a, b) => Math.abs(a - o.startSec) - Math.abs(b - o.startSec) || a - b)[0];
    return { startSec: best, durationSec: want };
  }
  const biggest = [...gaps].sort((a, b) => b[1] - b[0] - (a[1] - a[0]) || Math.abs(a[0] - o.startSec) - Math.abs(b[0] - o.startSec))[0];
  if (!biggest) return null;
  const durationSec = round3(biggest[1] - biggest[0]);
  return { startSec: within(biggest, durationSec), durationSec };
}

/** `fitOverlays` and the memes it had to drop because no room was left. */
export function fitOverlaysReport(plan: EditPlan): { plan: EditPlan; dropped: Overlay[] } {
  if (!plan.overlays.length) return { plan, dropped: [] };
  const total = planDuration(plan);
  const fitted = new Map<Overlay, Overlay | null>();
  const taken: Span[] = [];
  for (const o of plan.overlays) {
    if (o.kind === "meme") continue;
    const durationSec = round3(Math.max(MIN_OVERLAY_SEC, Math.min(o.durationSec, total)));
    const latest = Math.max(0, round3(total - durationSec));
    const startSec = o.anchor === "end" ? latest : o.anchor === "start" ? 0 : Math.min(o.startSec, latest);
    fitted.set(o, startSec === o.startSec && durationSec === o.durationSec ? o : { ...o, startSec, durationSec });
    taken.push([startSec, startSec + durationSec]);
  }
  // Memes keep their order: an earlier one holds its spot, a later one moves around it.
  for (const o of plan.overlays) {
    if (o.kind !== "meme") continue;
    const placed = placeMeme(o, total, taken);
    if (!placed) {
      fitted.set(o, null);
      continue;
    }
    taken.push([placed.startSec, placed.startSec + placed.durationSec]);
    fitted.set(o, placed.startSec === o.startSec && placed.durationSec === o.durationSec ? o : { ...o, ...placed });
  }
  const dropped = plan.overlays.filter((o) => fitted.get(o) === null);
  const overlays = plan.overlays.flatMap((o) => fitted.get(o) ?? []);
  return { plan: overlays.length === plan.overlays.length && overlays.every((o, i) => o === plan.overlays[i]) ? plan : { ...plan, overlays }, dropped };
}

/** Moves every overlay back inside the video after a cut: cards keep their anchor, memes move, shrink or, with no room left, go. */
export function fitOverlays(plan: EditPlan): EditPlan {
  return fitOverlaysReport(plan).plan;
}

export interface CardChoice {
  templateId: string;
  fields: Record<string, string>;
  /** Seconds on screen; the template's own default when absent. */
  durationSec?: number;
}

/** Sets (or, with null, removes) the plan's hook or follow-up card, placed at the start or the end. */
export function setCard(plan: EditPlan, kind: OverlayKind, choice: CardChoice | null): EditPlan {
  const others = plan.overlays.filter((o) => o.kind !== kind);
  if (!choice) return { ...plan, overlays: others };
  const tpl = templateById(choice.templateId);
  if (!tpl || tpl.kind !== kind) return plan;
  const fields = Object.fromEntries(Object.entries(choice.fields).filter(([key, value]) => value.trim() && tpl.fields.some((fd) => fd.key === key)));
  const overlay: Overlay = {
    id: kind === "hook" ? OVERLAY_IDS.hook : OVERLAY_IDS.followup,
    kind,
    templateId: tpl.id,
    startSec: 0,
    durationSec: choice.durationSec ?? tpl.durationSec,
    fields,
    anchor: kind === "hook" ? "start" : "end",
  };
  return fitOverlays({ ...plan, overlays: [...others, overlay] });
}

/** Longest the editor lets a card stay: 6 s, or the whole video if it is shorter. */
export function maxCardSec(plan: Pick<EditPlan, "segments">): number {
  return Math.max(MIN_OVERLAY_SEC, Math.min(6, planDuration(plan)));
}

export interface MemeChoice {
  templateId: string;
  fields: Record<string, string>;
  /** Asset ids of the owner's pictures (panels or background). */
  images?: string[];
  durationSec?: number;
  /** Where it starts on the finished video; moved to the nearest free spot when taken. */
  startSec?: number;
}

export type AddMemeResult = { ok: true; plan: EditPlan; overlay: Overlay } | { ok: false; reason: "unknown" | "blanks" | "full" | "no-room" };

/** The memes in the plan, in the order they were added. */
export function memesOf(plan: Pick<EditPlan, "overlays">): Overlay[] {
  return plan.overlays.filter((o) => o.kind === "meme");
}

/** Adds a meme card to the video, at the owner's spot or the nearest free one; refuses a third meme, an empty blank, or a video with no free half second. */
export function addMeme(plan: EditPlan, choice: MemeChoice): AddMemeResult {
  const tpl = memeById(choice.templateId);
  if (!tpl) return { ok: false, reason: "unknown" };
  if (missingMemeFields(tpl.id, choice.fields).length) return { ok: false, reason: "blanks" };
  if (memesOf(plan).length >= MAX_MEMES) return { ok: false, reason: "full" };
  const fields = Object.fromEntries(Object.entries(choice.fields).filter(([key, value]) => value.trim() && tpl.fields.some((fd) => fd.key === key)));
  let n = 1;
  while (plan.overlays.some((o) => o.id === `meme-${n}`)) n++;
  const overlay: Overlay = {
    id: `meme-${n}`,
    kind: "meme",
    templateId: tpl.id,
    startSec: Math.max(0, choice.startSec ?? 0),
    durationSec: Math.min(MEME_MAX_SEC, Math.max(MIN_OVERLAY_SEC, choice.durationSec ?? MEME_DEFAULT_SEC)),
    fields,
    images: (choice.images ?? []).slice(0, Math.min(MAX_MEME_IMAGES, Math.max(1, tpl.images))),
  };
  const { plan: fitted, dropped } = fitOverlaysReport({ ...plan, overlays: [...plan.overlays, overlay] });
  if (dropped.includes(overlay)) return { ok: false, reason: "no-room" };
  return { ok: true, plan: fitted, overlay: fitted.overlays.find((o) => o.id === overlay.id)! };
}

export function removeMeme(plan: EditPlan, id: string): EditPlan {
  return plan.overlays.some((o) => o.id === id && o.kind === "meme") ? { ...plan, overlays: plan.overlays.filter((o) => o.id !== id) } : plan;
}

/** Where everything except one overlay sits, for moving that one around the rest. */
const takenExcept = (plan: EditPlan, id: string): Span[] => plan.overlays.filter((o) => o.id !== id).map((o) => [o.startSec, o.startSec + o.durationSec]);

const withMeme = (plan: EditPlan, id: string, next: Overlay): EditPlan => ({ ...plan, overlays: plan.overlays.map((o) => (o.id === id ? next : o)) });

/** Moves a meme to start at `startSec`, keeping its length; if that spot is taken it goes to the nearest free one (as when it was added). */
export function moveMeme(plan: EditPlan, id: string, startSec: number): EditPlan {
  const o = plan.overlays.find((x) => x.id === id && x.kind === "meme");
  if (!o) return plan;
  const placed = placeMeme({ ...o, startSec: Math.max(0, startSec) }, planDuration(plan), takenExcept(plan, id));
  if (!placed || (placed.startSec === o.startSec && placed.durationSec === o.durationSec)) return plan;
  return withMeme(plan, id, { ...o, ...placed });
}

/**
 * Drags one end of a meme to `sec`, the other end staying put. It stays inside the free stretch it is in (it cannot
 * grow over the hook, the closing card or another meme), between half a second and `MEME_MAX_SEC` long.
 */
export function resizeMeme(plan: EditPlan, id: string, edge: "start" | "end", sec: number): EditPlan {
  const o = plan.overlays.find((x) => x.id === id && x.kind === "meme");
  if (!o) return plan;
  const total = planDuration(plan);
  const start = o.startSec;
  const end = o.startSec + o.durationSec;
  // The free stretch around the meme: from the end of whatever is before it to the start of whatever is after it.
  let lo = 0;
  let hi = total;
  for (const [from, to] of takenExcept(plan, id)) {
    if (to <= start + EPS) lo = Math.max(lo, to);
    if (from >= end - EPS) hi = Math.min(hi, from);
  }
  const next =
    edge === "start"
      ? { startSec: round3(Math.min(end - MIN_OVERLAY_SEC, Math.max(sec, lo, end - MEME_MAX_SEC))), endSec: end }
      : { startSec: start, endSec: round3(Math.max(start + MIN_OVERLAY_SEC, Math.min(sec, hi, start + MEME_MAX_SEC))) };
  const durationSec = round3(next.endSec - next.startSec);
  if (next.startSec === o.startSec && durationSec === o.durationSec) return plan;
  return withMeme(plan, id, { ...o, startSec: next.startSec, durationSec });
}

export interface MemeEdit {
  templateId?: string;
  fields?: Record<string, string>;
  images?: string[];
}

/**
 * Changes what a meme in the video shows: its card, words or pictures (where it sits stays). Words that do not
 * belong to the card and extra pictures are dropped. An empty required blank is allowed while the owner types;
 * such a meme is not drawn until it is filled (the export reports it).
 */
export function updateMeme(plan: EditPlan, id: string, edit: MemeEdit): EditPlan {
  const o = plan.overlays.find((x) => x.id === id && x.kind === "meme");
  const tpl = memeById(edit.templateId ?? o?.templateId ?? "");
  if (!o || !tpl) return plan;
  const typed = edit.fields ?? o.fields ?? {};
  const fields = Object.fromEntries(Object.entries(typed).filter(([key, value]) => value.trim() && tpl.fields.some((fd) => fd.key === key)));
  const images = (edit.images ?? o.images ?? []).slice(0, Math.min(MAX_MEME_IMAGES, Math.max(1, tpl.images)));
  return withMeme(plan, id, { ...o, templateId: tpl.id, fields, images });
}
