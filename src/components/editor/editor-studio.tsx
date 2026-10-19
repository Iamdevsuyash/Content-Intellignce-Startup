"use client";

import { useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { Check } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { defaultPlan, type EditorMedia } from "@/lib/editor/default-plan";
import { MAX_SOURCES, type EditPlan } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import type { Asset } from "@/lib/types";
import { cn } from "@/lib/utils";
import { ContextStep, parseTags, type ContextForm } from "./context-step";
import { EditStep } from "./edit-step";
import { EntryChoice, type EditorKind } from "./entry-choice";
import { MediaStep } from "./media-step";

type Stage = "entry" | "media" | "context" | "edit";
const STEPS = ["media", "context", "edit"] as const;

interface EditorStudioProps {
  /** The workspace's videos and photos. */
  assets: Asset[];
  /** When set, uploads and rendering are disabled and this explains why. */
  lockedReason?: string;
}

/** One guided flow: choose what to make, pick files, say what it is about, then edit and export. */
export function EditorStudio({ assets, lockedReason }: EditorStudioProps) {
  const t = useT();
  const [stage, setStage] = useState<Stage>("entry");
  const [kind, setKind] = useState<EditorKind>("video");
  const [library, setLibrary] = useState(assets);
  const [selected, setSelected] = useState<string[]>([]);
  const [context, setContext] = useState<ContextForm>({ description: "", tags: "" });
  const [plan, setPlan] = useState<EditPlan | null>(null);

  const begin = (next: EditorKind) => {
    setKind(next);
    setStage("media");
  };

  const toContext = () => setStage("context");
  const toEdit = () => {
    const media = selected.flatMap<EditorMedia>((id) => {
      const a = library.find((x) => x.id === id);
      if (!a) return [];
      return a.mimeType.startsWith("video/") ? [{ assetId: a.id, kind: "video" as const, durationSec: a.durationSec ?? 0 }] : [{ assetId: a.id, kind: "photo" as const }];
    });
    setPlan(defaultPlan(media, { description: context.description, tags: parseTags(context.tags) }));
    setStage("edit");
  };
  const restart = () => {
    setSelected([]);
    setPlan(null);
    setStage("entry");
  };

  const labels = { media: t("editor.steps.choose"), context: t("editor.steps.context"), edit: t("editor.steps.edit") };
  const at = STEPS.indexOf(stage as (typeof STEPS)[number]);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      {lockedReason && (
        <Alert>
          <AlertDescription>{lockedReason}</AlertDescription>
        </Alert>
      )}
      {stage !== "entry" && (
        <ol className="flex items-center gap-2 text-sm" aria-label={t("editor.steps.progress")}>
          {STEPS.map((s, i) => (
            <li key={s} className="flex items-center gap-2" aria-current={i === at ? "step" : undefined}>
              <span className={cn("flex size-6 items-center justify-center rounded-full text-xs font-semibold", i < at ? "bg-primary text-primary-foreground" : i === at ? "bg-primary/15 text-primary ring-2 ring-primary" : "bg-muted text-muted-foreground")}>
                {i < at ? <Check className="size-3.5" /> : i + 1}
              </span>
              <span className={i === at ? "font-medium" : "text-muted-foreground"}>{labels[s]}</span>
              {i < STEPS.length - 1 && <span className="mx-1 h-px w-6 bg-border" />}
            </li>
          ))}
        </ol>
      )}

      {/* Steps slide in; people who ask their device for less motion get a plain fade. */}
      <MotionConfig reducedMotion="user">
        <AnimatePresence mode="wait">
          <motion.div key={stage} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.18 }}>
            {stage === "entry" && <EntryChoice onPick={begin} />}
            {stage === "media" && <MediaStep library={library} selected={selected} kind={kind} disabled={Boolean(lockedReason)} onLibrary={(created) => setLibrary((list) => [...created, ...list])} onSelected={setSelected} />}
            {stage === "context" && <ContextStep value={context} onChange={setContext} />}
            {stage === "edit" && plan && <EditStep plan={plan} library={library} disabled={Boolean(lockedReason)} onPlan={setPlan} onRestart={restart} />}
          </motion.div>
        </AnimatePresence>
      </MotionConfig>

      {(stage === "media" || stage === "context") && (
        <div className="space-y-2">
          <div className="flex justify-between">
            <Button type="button" variant="ghost" onClick={() => setStage(stage === "media" ? "entry" : "media")}>
              {t("editor.nav.back")}
            </Button>
            <Button type="button" disabled={stage === "media" && (selected.length === 0 || selected.length > MAX_SOURCES)} onClick={stage === "media" ? toContext : toEdit}>
              {t("editor.nav.continue")}
            </Button>
          </div>
          {stage === "media" && selected.length === 0 && <p className="text-right text-xs text-muted-foreground">{t("editor.nav.pickFirst")}</p>}
        </div>
      )}
    </div>
  );
}
