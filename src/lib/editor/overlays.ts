/**
 * Placing the hook and the follow-up card on the finished video. Pure.
 *
 * The owner picks a template and fills its blanks; where it sits is automatic: the hook at the very start
 * (from the first frame, so it doubles as the cover), the follow-up card at the end. The plan stores
 * absolute times, so `fitOverlays` re-places them whenever the cut changes the video's length.
 */
import { templateById } from "./templates";
import { planDuration, type EditPlan, type Overlay, type OverlayKind } from "./types";

const round3 = (n: number) => Math.round(n * 1000) / 1000;
/** The shortest a card stays on screen (the schema's own floor). */
export const MIN_OVERLAY_SEC = 0.5;
/** Ids of the three cards the editor manages; one of each kind at most. */
export const OVERLAY_IDS = { hook: "hook", meme: "meme", followup: "followup" } as const;

/** The editor's card of this kind, if the plan has one. */
export function overlayOf(plan: Pick<EditPlan, "overlays">, kind: OverlayKind): Overlay | undefined {
  return plan.overlays.find((o) => o.kind === kind);
}

/** Moves every overlay back inside the video after a cut, keeping its anchor. */
export function fitOverlays(plan: EditPlan): EditPlan {
  if (!plan.overlays.length) return plan;
  const total = planDuration(plan);
  const overlays = plan.overlays.map((o) => {
    const durationSec = round3(Math.max(MIN_OVERLAY_SEC, Math.min(o.durationSec, total)));
    const latest = Math.max(0, round3(total - durationSec));
    const startSec = o.anchor === "end" ? latest : o.anchor === "start" ? 0 : Math.min(o.startSec, latest);
    return startSec === o.startSec && durationSec === o.durationSec ? o : { ...o, startSec, durationSec };
  });
  return overlays.every((o, i) => o === plan.overlays[i]) ? plan : { ...plan, overlays };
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
    id: OVERLAY_IDS[kind],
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
  /** The catalogue format the caption came from (kept for the owner's reference; the caption is what is drawn). */
  formatId: string;
  caption: string;
  /** Seconds on screen. */
  durationSec?: number;
  /** Where it appears on the finished video; after the hook when absent. */
  startSec?: number;
}

/** How long a meme stays up unless the owner changes it. */
export const MEME_DEFAULT_SEC = 3;
/** The latest the meme may start, so it is fully on screen before the video ends. */
export function latestMemeStart(plan: Pick<EditPlan, "segments">, durationSec: number): number {
  return Math.max(0, round3(planDuration(plan) - durationSec));
}

/** Sets (or, with null, removes) the plan's meme caption. An empty caption removes it. */
export function setMeme(plan: EditPlan, choice: MemeChoice | null): EditPlan {
  const others = plan.overlays.filter((o) => o.kind !== "meme");
  const caption = choice?.caption.replace(/\s+/g, " ").trim();
  if (!choice || !caption) return { ...plan, overlays: others };
  const hook = overlayOf(plan, "hook");
  const durationSec = Math.max(MIN_OVERLAY_SEC, Math.min(choice.durationSec ?? MEME_DEFAULT_SEC, maxCardSec(plan)));
  // By default the meme comes in just after the hook, so the two never share the upper part of the frame.
  const startSec = choice.startSec ?? (hook ? hook.startSec + hook.durationSec : 0);
  const overlay: Overlay = { id: OVERLAY_IDS.meme, kind: "meme", templateId: choice.formatId, startSec: Math.max(0, startSec), durationSec, text: caption.slice(0, 120) };
  return fitOverlays({ ...plan, overlays: [...others, overlay] });
}
