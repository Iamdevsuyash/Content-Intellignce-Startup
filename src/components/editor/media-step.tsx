"use client";

import { useRef, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { AssetThumb } from "@/components/assets/asset-thumb";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { ACCEPTED_IMAGE_TYPES } from "@/lib/assets/upload";
import { uploadVideoClip } from "@/lib/assets/video-client";
import { ACCEPTED_VIDEO_TYPES, isVideoMime } from "@/lib/assets/video-upload";
import { EDITOR_MAX_SEC, MAX_SOURCES } from "@/lib/editor/types";
import { useT } from "@/lib/i18n/client";
import type { Asset } from "@/lib/types";
import { cn } from "@/lib/utils";
import type { EditorKind } from "./entry-choice";

interface MediaStepProps {
  library: Asset[];
  selected: string[];
  kind: EditorKind;
  disabled: boolean;
  onLibrary: (assets: Asset[]) => void;
  onSelected: (ids: string[]) => void;
}

const tooLong = (a: Asset) => a.mimeType.startsWith("video/") && (a.durationSec ?? 0) > EDITOR_MAX_SEC;

/** Choose files from Brand Assets or upload new ones; the order of choosing is the order of the parts. */
export function MediaStep({ library, selected, kind, disabled, onLibrary, onSelected }: MediaStepProps) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [filter, setFilter] = useState<EditorKind>(kind);
  const [status, setStatus] = useState("");
  const busy = status !== "";
  const isKind = (a: Asset, k: EditorKind) => a.mimeType.startsWith(k === "video" ? "video/" : "image/");
  const visible = library.filter((a) => isKind(a, filter));
  const inOtherTab = library.filter((a) => isKind(a, filter === "video" ? "photo" : "video")).length;

  const toggle = (a: Asset) => {
    if (tooLong(a)) return;
    if (selected.includes(a.id)) return onSelected(selected.filter((id) => id !== a.id));
    if (selected.length < MAX_SOURCES) onSelected([...selected, a.id]);
  };

  const upload = async (list: FileList | null) => {
    const files = Array.from(list ?? []);
    if (!files.length) return;
    const created: Asset[] = [];
    for (const file of files) {
      try {
        setStatus(t("editor.media.uploadingFile", { name: file.name }));
        if (isVideoMime(file.type)) {
          created.push(await uploadVideoClip(file, { description: "", tags: [] }, (f) => setStatus(t("editor.media.uploadingProgress", { name: file.name, pct: Math.round(f * 100) }))));
        } else {
          const body = new FormData();
          body.set("file", file);
          body.set("type", "photo");
          const res = await fetch("/api/assets", { method: "POST", body });
          const json = (await res.json().catch(() => ({}))) as { data?: Asset; error?: string };
          if (!res.ok || !json.data) throw new Error(json.error ?? t("editor.media.uploadFailed"));
          created.push(json.data);
        }
      } catch (err) {
        toast.error(`${file.name}: ${err instanceof Error ? err.message : t("editor.media.uploadFailed")}`);
      }
    }
    setStatus("");
    if (inputRef.current) inputRef.current.value = "";
    if (created.length) {
      onLibrary(created);
      onSelected([...selected, ...created.map((a) => a.id)].slice(0, MAX_SOURCES));
      toast.success(t("editor.media.uploaded", { n: created.length }));
    }
  };

  return (
    <SectionCard
      title={t("editor.media.title")}
      description={t("editor.media.description", { max: EDITOR_MAX_SEC })}
      actions={
        <>
          <input ref={inputRef} type="file" multiple hidden accept={[...ACCEPTED_VIDEO_TYPES, ...ACCEPTED_IMAGE_TYPES].join(",")} onChange={(e) => void upload(e.target.files)} />
          <Button type="button" size="sm" variant="outline" disabled={disabled || busy} onClick={() => inputRef.current?.click()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />} {t("editor.media.upload")}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div className="inline-flex rounded-lg bg-muted p-0.5 text-sm">
            {(["video", "photo"] as const).map((k) => (
              <button key={k} type="button" onClick={() => setFilter(k)} className={cn("rounded-md px-3 py-1 transition", filter === k ? "bg-background font-medium shadow-sm" : "text-muted-foreground")}>
                {t(k === "video" ? "editor.media.filterVideos" : "editor.media.filterPhotos")}
              </button>
            ))}
          </div>
          <span className="text-xs text-muted-foreground">{t("editor.media.selected", { n: selected.length, max: MAX_SOURCES })}</span>
        </div>
        {status && <p className="text-xs text-muted-foreground" role="status">{status}</p>}
        {visible.length === 0 ? (
          <EmptyState icon={Upload} title={t("editor.media.empty")} description={inOtherTab ? t("editor.media.emptyOther", { n: inOtherTab }) : t("editor.media.emptyHint")} />
        ) : (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {visible.map((a) => {
              const order = selected.indexOf(a.id);
              const blocked = tooLong(a);
              return (
                <li key={a.id}>
                  <button
                    type="button"
                    onClick={() => toggle(a)}
                    disabled={blocked}
                    aria-pressed={order >= 0}
                    className={cn("relative block w-full overflow-hidden rounded-lg border-2 transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", order >= 0 ? "border-primary" : "border-transparent hover:border-border", blocked && "opacity-40")}
                  >
                    <AssetThumb asset={a} className="aspect-[3/4] w-full" />
                    {order >= 0 && <span className="absolute left-1.5 top-1.5 rounded-full bg-primary px-2 py-0.5 text-[11px] font-semibold text-primary-foreground">{t("editor.media.pickOrder", { n: order + 1 })}</span>}
                    {blocked && <span className="absolute inset-x-0 bottom-0 bg-black/70 py-0.5 text-center text-[10px] text-white">{t("editor.media.tooLong", { max: EDITOR_MAX_SEC })}</span>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </SectionCard>
  );
}
