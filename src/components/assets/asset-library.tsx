"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImagePlus, Images, Loader2, Lock, Pencil, Trash2, Upload } from "lucide-react";
import { toast } from "sonner";
import { EmptyState } from "@/components/shared/empty-state";
import { SectionCard } from "@/components/shared/section-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { ACCEPTED_IMAGE_TYPES, MAX_UPLOAD_BYTES, UPLOADABLE_ASSET_TYPES } from "@/lib/assets/upload";
import { uploadVideoClip } from "@/lib/assets/video-client";
import { ACCEPTED_VIDEO_TYPES, MAX_VIDEO_UPLOAD_BYTES, isVideoMime } from "@/lib/assets/video-upload";
import { useT } from "@/lib/i18n/client";
import type { Asset, AssetType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AssetThumb } from "./asset-thumb";

const SELECT_CLASS =
  "flex h-11 w-full rounded-xl border border-input bg-background px-4 py-1 text-[15px] shadow-sm transition-colors focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-60";

const IMAGE_MB = MAX_UPLOAD_BYTES / 1024 / 1024;
const VIDEO_MB = MAX_VIDEO_UPLOAD_BYTES / 1024 / 1024;
type UploadableType = (typeof UPLOADABLE_ASSET_TYPES)[number];

interface AssetLibraryProps {
  initialAssets: Asset[];
  /** When set, uploads and edits are disabled and this explains why. */
  lockedReason?: string;
}

export function AssetLibrary({ initialAssets, lockedReason }: AssetLibraryProps) {
  const t = useT();
  const router = useRouter();
  const [assets, setAssets] = useState(initialAssets);
  const [filter, setFilter] = useState<AssetType | "all">("all");
  const [editing, setEditing] = useState<Asset | null>(null);
  const [deleting, setDeleting] = useState<Asset | null>(null);
  // The uploader opens on request; a library with nothing in it starts with it open.
  const [uploadOpen, setUploadOpen] = useState(initialAssets.length === 0);
  const readOnly = Boolean(lockedReason);

  const counts = assets.reduce<Partial<Record<AssetType, number>>>((acc, a) => ({ ...acc, [a.type]: (acc[a.type] ?? 0) + 1 }), {});
  const visible = filter === "all" ? assets : assets.filter((a) => a.type === filter);
  const filters = (["all", ...UPLOADABLE_ASSET_TYPES, "generated"] as const).filter((f) => f === "all" || counts[f]);

  const onUploaded = (created: Asset[]) => {
    setAssets((list) => [...created, ...list]);
    setUploadOpen(false);
    router.refresh();
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    setAssets((list) => list.filter((a) => a.id !== target.id));
    try {
      const res = await fetch(`/api/assets/${target.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? t("assets.deleteFailed"));
      toast.success(t("assets.deleted"));
      router.refresh();
    } catch (err) {
      setAssets((list) => [target, ...list]);
      toast.error(err instanceof Error ? err.message : t("assets.deleteFailed"));
    }
  };

  return (
    <div className="space-y-6">
      {readOnly ? (
        <div className="inline-flex items-center gap-1.5 rounded-xl bg-surface px-2 py-1 text-xs text-muted-foreground">
          <Lock className="size-3" /> {lockedReason}
        </div>
      ) : uploadOpen ? (
        <UploadPanel onUploaded={onUploaded} onClose={() => setUploadOpen(false)} />
      ) : null}

      <SectionCard
        title={t("assets.libraryTitle")}
        description={assets.length === 1 ? t("assets.countOne") : t("assets.countMany", { n: assets.length })}
        actions={
          !readOnly && !uploadOpen ? (
            <Button size="lg" className="gap-2 shadow-lg shadow-primary/25" onClick={() => setUploadOpen(true)}>
              <Upload className="size-4" /> {t("generator.form.addPhotos")}
            </Button>
          ) : undefined
        }
      >
        {assets.length === 0 ? (
          <EmptyState
            icon={Images}
            title={t("assets.emptyTitle")}
            description={t("assets.emptyBody")}
          />
        ) : (
          <div className="space-y-4">
            {filters.length > 2 && (
              <div className="flex flex-wrap gap-2">
                {filters.map((f) => (
                  <button
                    key={f}
                    type="button"
                    onClick={() => setFilter(f)}
                    className={cn(
                      "min-h-10 rounded-full border px-4 text-sm font-medium capitalize transition-colors",
                      filter === f ? "border-primary bg-primary/10 text-primary" : "border-border bg-card text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t(`assets.types.${f}`)} <span className="opacity-60">{f === "all" ? assets.length : counts[f]}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
              {visible.map((asset) => (
                <AssetCard
                  key={asset.id}
                  asset={asset}
                  readOnly={readOnly}
                  onEdit={() => setEditing(asset)}
                  onDelete={() => setDeleting(asset)}
                />
              ))}
            </div>
          </div>
        )}
      </SectionCard>

      <EditAssetDialog
        asset={editing}
        onOpenChange={(open) => !open && setEditing(null)}
        onSaved={(updated) => {
          setAssets((list) => list.map((a) => (a.id === updated.id ? updated : a)));
          setEditing(null);
          router.refresh();
        }}
      />

      <Dialog open={Boolean(deleting)} onOpenChange={(open) => !open && setDeleting(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>{t("assets.deleteTitle")}</DialogTitle>
            <DialogDescription>
              {t("assets.deleteBody")}
              {deleting?.type === "logo" ? t("assets.deleteBodyLogo") : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function UploadPanel({ onUploaded, onClose }: { onUploaded: (assets: Asset[]) => void; onClose: () => void }) {
  const t = useT();
  const inputRef = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [type, setType] = useState<AssetType>("photo");
  const [description, setDescription] = useState("");
  const [tags, setTags] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  const [dragOver, setDragOver] = useState(false);

  const pick = (list: FileList | null) => {
    const chosen = Array.from(list ?? []);
    const fits = (f: File) => (isVideoMime(f.type) ? f.size <= MAX_VIDEO_UPLOAD_BYTES : ACCEPTED_IMAGE_TYPES.includes(f.type as never) && f.size <= MAX_UPLOAD_BYTES);
    const rejected = chosen.filter((f) => !fits(f));
    if (rejected.length) toast.error(t("assets.skipped", { names: rejected.map((f) => f.name).join(", "), imageMb: IMAGE_MB, videoMb: VIDEO_MB }));
    setFiles(chosen.filter((f) => !rejected.includes(f)));
  };

  const upload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (files.length === 0) return;
    setBusy(true);
    const created: Asset[] = [];
    const failed: string[] = [];
    for (const file of files) {
      if (isVideoMime(file.type)) {
        // Videos go straight to storage, then the app reads and registers them.
        try {
          setStatus(t("assets.uploadingFile", { name: file.name }));
          const tagList = tags.split(/[\n,]/).map((tag) => tag.trim()).filter(Boolean);
          created.push(await uploadVideoClip(file, { description, tags: tagList }, (f) => setStatus(t("assets.uploadingProgress", { name: file.name, pct: Math.round(f * 100) }))));
        } catch (err) {
          failed.push(`${file.name}: ${err instanceof Error ? err.message : t("assets.uploadFailed")}`);
        }
        continue;
      }
      const body = new FormData();
      body.set("file", file);
      body.set("type", type);
      body.set("description", description);
      body.set("tags", tags);
      try {
        const res = await fetch("/api/assets", { method: "POST", body });
        const json = (await res.json().catch(() => ({}))) as { data?: Asset; error?: string };
        if (!res.ok || !json.data) throw new Error(json.error ?? t("assets.uploadFailed"));
        created.push(json.data);
      } catch (err) {
        failed.push(`${file.name}: ${err instanceof Error ? err.message : t("assets.uploadFailed")}`);
      }
    }
    setBusy(false);
    setStatus("");
    if (created.length) {
      onUploaded(created);
      toast.success(created.length === 1 ? t("assets.uploadedOne") : t("assets.uploadedMany", { n: created.length }));
      setFiles([]);
      setDescription("");
      setTags("");
      if (inputRef.current) inputRef.current.value = "";
    }
    failed.forEach((msg) => toast.error(msg));
  };

  return (
    <SectionCard
      title={t("assets.uploadTitle")}
      description={t("assets.uploadDescription", { imageMb: IMAGE_MB, videoMb: VIDEO_MB })}
      actions={
        <Button type="button" variant="ghost" onClick={onClose}>
          {t("common.cancel")}
        </Button>
      }
    >
      <form onSubmit={upload} className="grid gap-6 md:grid-cols-[1fr_1fr]">
        <label
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            pick(e.dataTransfer.files);
          }}
          className={cn(
            "flex min-h-56 cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed px-6 py-8 text-center text-[15px] text-muted-foreground transition-colors",
            dragOver ? "border-primary bg-primary/5" : "border-border bg-background hover:border-primary/60",
          )}
        >
          <span className="flex size-14 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <ImagePlus className="size-7" />
          </span>
          {files.length ? (
            <span className="font-medium text-foreground">
              {files.length === 1 ? files[0].name : t("assets.filesSelected", { n: files.length })}
            </span>
          ) : (
            <span>{t("assets.dropHere")}</span>
          )}
          <input
            ref={inputRef}
            type="file"
            accept={[...ACCEPTED_IMAGE_TYPES, ...ACCEPTED_VIDEO_TYPES].join(",")}
            multiple
            className="sr-only"
            onChange={(e) => pick(e.target.files)}
          />
        </label>

        <fieldset disabled={busy} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="asset-type">{t("assets.type")}</Label>
            <select id="asset-type" value={type} onChange={(e) => setType(e.target.value as AssetType)} className={SELECT_CLASS}>
              {UPLOADABLE_ASSET_TYPES.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`assets.types.${kind}`)}
                </option>
              ))}
            </select>
            <p className="text-xs text-muted-foreground">{t(`assets.hints.${type as UploadableType}`)}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="asset-description">{t("assets.descriptionLabel")}</Label>
            <Input
              id="asset-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t("assets.descriptionPlaceholder")}
              maxLength={500}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="asset-tags">
              {t("assets.tags")} <span className="ml-1 text-xs font-normal text-muted-foreground">{t("assets.tagsHint")}</span>
            </Label>
            <Input id="asset-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder={t("assets.tagsPlaceholder")} />
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="lg" className="gap-2 shadow-lg shadow-primary/25" disabled={files.length === 0}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Upload className="size-4" />}
              {busy ? status || t("assets.uploading") : files.length > 1 ? t("assets.uploadN", { n: files.length }) : t("assets.upload")}
            </Button>
          </div>
        </fieldset>
      </form>
    </SectionCard>
  );
}

function AssetCard({ asset, readOnly, onEdit, onDelete }: { asset: Asset; readOnly: boolean; onEdit: () => void; onDelete: () => void }) {
  const t = useT();
  return (
    <div className="group overflow-hidden rounded-3xl border border-border bg-card shadow-sm">
      <div className="relative">
        {readOnly ? (
          <AssetThumb asset={asset} className="aspect-square" />
        ) : (
          <button type="button" onClick={onEdit} aria-label={t("assets.editLabel")} className="block w-full cursor-pointer">
            <AssetThumb asset={asset} className="aspect-square" />
          </button>
        )}
        {!readOnly && (
          <div className="absolute right-2 top-2 flex gap-1.5 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
            <Button size="icon" variant="secondary" className="size-9" onClick={onEdit} aria-label={t("assets.editLabel")}>
              <Pencil className="size-4" />
            </Button>
            <Button size="icon" variant="secondary" className="size-9 text-destructive" onClick={onDelete} aria-label={t("assets.deleteLabel")}>
              <Trash2 className="size-4" />
            </Button>
          </div>
        )}
      </div>
      <div className="space-y-2 p-4">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="secondary" className="capitalize">
            {t(`assets.types.${asset.type}`)}
          </Badge>
          <span className="text-xs text-muted-foreground">
            {asset.width && asset.height ? `${asset.width}×${asset.height}` : ""} · {formatBytes(asset.bytes)}
          </span>
        </div>
        <p className="line-clamp-2 min-h-10 text-sm text-muted-foreground">{asset.description || t("assets.noDescription")}</p>
        {asset.tags.length > 0 && <p className="truncate text-xs text-muted-foreground">#{asset.tags.join(" #")}</p>}
      </div>
    </div>
  );
}

function EditAssetDialog({ asset, onOpenChange, onSaved }: { asset: Asset | null; onOpenChange: (open: boolean) => void; onSaved: (asset: Asset) => void }) {
  return (
    <Dialog open={Boolean(asset)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        {/* Keyed so the form re-initialises for each asset. */}
        {asset && <EditAssetForm key={asset.id} asset={asset} onCancel={() => onOpenChange(false)} onSaved={onSaved} />}
      </DialogContent>
    </Dialog>
  );
}

function EditAssetForm({ asset, onCancel, onSaved }: { asset: Asset; onCancel: () => void; onSaved: (asset: Asset) => void }) {
  const t = useT();
  const [type, setType] = useState(asset.type);
  const [description, setDescription] = useState(asset.description);
  const [tags, setTags] = useState(asset.tags.join(", "));
  const [busy, setBusy] = useState(false);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const body = {
        ...(asset.type !== "generated" && asset.type !== "video" ? { type } : {}),
        description,
        tags: tags.split(","),
      };
      const res = await fetch(`/api/assets/${asset.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = (await res.json().catch(() => ({}))) as { data?: Asset; error?: string };
      if (!res.ok || !json.data) throw new Error(json.error ?? t("assets.saveFailed"));
      toast.success(t("assets.updated"));
      onSaved(json.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("assets.saveFailed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <DialogHeader>
        <DialogTitle>{t("assets.editTitle")}</DialogTitle>
        <DialogDescription>{t("assets.editBody")}</DialogDescription>
      </DialogHeader>
      <AssetThumb asset={asset} className="mx-auto aspect-square w-40 rounded-xl" />
      <fieldset disabled={busy} className="grid gap-3">
        {asset.type !== "generated" && asset.type !== "video" && (
          <div className="space-y-1.5">
            <Label htmlFor="edit-type">{t("assets.type")}</Label>
            <select id="edit-type" value={type} onChange={(e) => setType(e.target.value as AssetType)} className={SELECT_CLASS}>
              {UPLOADABLE_ASSET_TYPES.map((kind) => (
                <option key={kind} value={kind}>
                  {t(`assets.types.${kind}`)}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="edit-description">{t("assets.descriptionLabel")}</Label>
          <Textarea id="edit-description" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={500} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="edit-tags">{t("assets.tags")}</Label>
          <Input id="edit-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder={t("assets.tagsHint")} />
        </div>
      </fieldset>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? t("common.saving") : t("common.save")}
        </Button>
      </DialogFooter>
    </form>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
