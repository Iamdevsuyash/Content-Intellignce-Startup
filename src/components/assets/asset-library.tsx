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
import type { Asset, AssetType } from "@/lib/types";
import { cn } from "@/lib/utils";
import { AssetThumb } from "./asset-thumb";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm capitalize shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

const TYPE_HINTS: Record<(typeof UPLOADABLE_ASSET_TYPES)[number], string> = {
  logo: "Your logo, ideally a PNG with a transparent background",
  photo: "Shop, location or atmosphere photos",
  product: "Products, dishes or services in action",
  team: "People behind the business",
  marketing: "Existing posters, flyers or ads",
};

interface AssetLibraryProps {
  initialAssets: Asset[];
  /** When set, uploads and edits are disabled and this explains why. */
  lockedReason?: string;
}

export function AssetLibrary({ initialAssets, lockedReason }: AssetLibraryProps) {
  const router = useRouter();
  const [assets, setAssets] = useState(initialAssets);
  const [filter, setFilter] = useState<AssetType | "all">("all");
  const [editing, setEditing] = useState<Asset | null>(null);
  const [deleting, setDeleting] = useState<Asset | null>(null);
  const readOnly = Boolean(lockedReason);

  const counts = assets.reduce<Partial<Record<AssetType, number>>>((acc, a) => ({ ...acc, [a.type]: (acc[a.type] ?? 0) + 1 }), {});
  const visible = filter === "all" ? assets : assets.filter((a) => a.type === filter);
  const filters = (["all", ...UPLOADABLE_ASSET_TYPES, "generated"] as const).filter((t) => t === "all" || counts[t]);

  const onUploaded = (created: Asset[]) => {
    setAssets((list) => [...created, ...list]);
    router.refresh();
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    const target = deleting;
    setDeleting(null);
    setAssets((list) => list.filter((a) => a.id !== target.id));
    try {
      const res = await fetch(`/api/assets/${target.id}`, { method: "DELETE" });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Failed to delete");
      toast.success("Asset deleted");
      router.refresh();
    } catch (err) {
      setAssets((list) => [target, ...list]);
      toast.error(err instanceof Error ? err.message : "Failed to delete asset");
    }
  };

  return (
    <div className="space-y-6">
      {readOnly ? (
        <div className="inline-flex items-center gap-1.5 rounded-md bg-surface px-2 py-1 text-[11px] text-muted-foreground">
          <Lock className="size-3" /> {lockedReason}
        </div>
      ) : (
        <UploadPanel onUploaded={onUploaded} />
      )}

      <SectionCard
        title="Library"
        description={`${assets.length} asset${assets.length === 1 ? "" : "s"}. Generated posts prefer these over AI imagery when they fit the topic.`}
      >
        {assets.length === 0 ? (
          <EmptyState
            icon={Images}
            title="No assets yet"
            description="Upload your logo and a few real photos of your business, products and team. Authentic photos make generated posts look like yours."
          />
        ) : (
          <div className="space-y-4">
            {filters.length > 2 && (
              <div className="flex flex-wrap gap-1.5">
                {filters.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setFilter(t)}
                    className={cn(
                      "rounded-full border px-2.5 py-1 text-xs capitalize transition-colors",
                      filter === t ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {t} <span className="opacity-60">{t === "all" ? assets.length : counts[t]}</span>
                  </button>
                ))}
              </div>
            )}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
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
            <DialogTitle>Delete this asset?</DialogTitle>
            <DialogDescription>
              The file is removed permanently.{deleting?.type === "logo" ? " If it is your brand logo, the logo is cleared too." : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={confirmDelete}>
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function UploadPanel({ onUploaded }: { onUploaded: (assets: Asset[]) => void }) {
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
    if (rejected.length) toast.error(`Skipped ${rejected.map((f) => f.name).join(", ")}: PNG, JPEG or WebP up to ${MAX_UPLOAD_BYTES / 1024 / 1024} MB, or MP4, MOV or WebM video up to ${MAX_VIDEO_UPLOAD_BYTES / 1024 / 1024} MB.`);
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
          setStatus(`Uploading ${file.name}…`);
          const tagList = tags.split(/[\n,]/).map((t) => t.trim()).filter(Boolean);
          created.push(await uploadVideoClip(file, { description, tags: tagList }, (f) => setStatus(`Uploading ${file.name}… ${Math.round(f * 100)}%`)));
        } catch (err) {
          failed.push(`${file.name}: ${err instanceof Error ? err.message : "Upload failed"}`);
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
        if (!res.ok || !json.data) throw new Error(json.error ?? "Upload failed");
        created.push(json.data);
      } catch (err) {
        failed.push(`${file.name}: ${err instanceof Error ? err.message : "Upload failed"}`);
      }
    }
    setBusy(false);
    setStatus("");
    if (created.length) {
      onUploaded(created);
      toast.success(`Uploaded ${created.length} asset${created.length === 1 ? "" : "s"}`);
      setFiles([]);
      setDescription("");
      setTags("");
      if (inputRef.current) inputRef.current.value = "";
    }
    failed.forEach((msg) => toast.error(msg));
  };

  return (
    <SectionCard title="Upload" description="PNG, JPEG or WebP images up to 8 MB, or MP4, MOV or WebM clips up to 100 MB and 60 s (used as video scenes). Describe and tag them so the generator can pick the right one.">
      <form onSubmit={upload} className="grid gap-4 md:grid-cols-[1fr_1fr]">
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
            "flex min-h-40 cursor-pointer flex-col items-center justify-center gap-2 rounded-lg border border-dashed px-4 py-6 text-center text-xs text-muted-foreground transition-colors",
            dragOver ? "border-primary bg-primary/5" : "border-border hover:border-primary/60",
          )}
        >
          <ImagePlus className="size-6 text-primary" />
          {files.length ? (
            <span className="text-foreground">
              {files.length === 1 ? files[0].name : `${files.length} files selected`}
            </span>
          ) : (
            <span>Drop images or video clips here, or click to choose</span>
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

        <fieldset disabled={busy} className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="asset-type">Type</Label>
            <select id="asset-type" value={type} onChange={(e) => setType(e.target.value as AssetType)} className={SELECT_CLASS}>
              {UPLOADABLE_ASSET_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
            <p className="text-[11px] text-muted-foreground">{TYPE_HINTS[type as keyof typeof TYPE_HINTS]}</p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="asset-description">Description</Label>
            <Input
              id="asset-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g. Chocolate truffle cake on the counter"
              maxLength={500}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="asset-tags">
              Tags <span className="ml-1 text-[11px] font-normal text-muted-foreground">Comma-separated</span>
            </Label>
            <Input id="asset-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="cakes, bestseller, diwali" />
          </div>
          <div className="flex justify-end">
            <Button type="submit" size="sm" className="gap-1.5" disabled={files.length === 0}>
              {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Upload className="size-3.5" />}
              {busy ? status || "Uploading…" : files.length > 1 ? `Upload ${files.length} files` : "Upload"}
            </Button>
          </div>
        </fieldset>
      </form>
    </SectionCard>
  );
}

function AssetCard({ asset, readOnly, onEdit, onDelete }: { asset: Asset; readOnly: boolean; onEdit: () => void; onDelete: () => void }) {
  return (
    <div className="group overflow-hidden rounded-lg border border-border/70 bg-card">
      <div className="relative">
        <AssetThumb asset={asset} className="aspect-square" />
        {!readOnly && (
          <div className="absolute right-1.5 top-1.5 flex gap-1 opacity-0 transition-opacity group-focus-within:opacity-100 group-hover:opacity-100">
            <Button size="icon" variant="secondary" className="size-7" onClick={onEdit} aria-label="Edit asset">
              <Pencil className="size-3.5" />
            </Button>
            <Button size="icon" variant="secondary" className="size-7 text-destructive" onClick={onDelete} aria-label="Delete asset">
              <Trash2 className="size-3.5" />
            </Button>
          </div>
        )}
      </div>
      <div className="space-y-1 p-2.5">
        <div className="flex items-center justify-between gap-2">
          <Badge variant="secondary" className="capitalize">
            {asset.type}
          </Badge>
          <span className="text-[11px] text-muted-foreground">
            {asset.width && asset.height ? `${asset.width}×${asset.height}` : ""} · {formatBytes(asset.bytes)}
          </span>
        </div>
        <p className="line-clamp-2 min-h-8 text-xs text-muted-foreground">{asset.description || "No description"}</p>
        {asset.tags.length > 0 && <p className="truncate text-[11px] text-muted-foreground">#{asset.tags.join(" #")}</p>}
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
      if (!res.ok || !json.data) throw new Error(json.error ?? "Failed to save");
      toast.success("Asset updated");
      onSaved(json.data);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save asset");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-4">
      <DialogHeader>
        <DialogTitle>Edit asset</DialogTitle>
        <DialogDescription>Good descriptions and tags help the generator choose this asset for the right topics.</DialogDescription>
      </DialogHeader>
      <AssetThumb asset={asset} className="mx-auto aspect-square w-40 rounded-md" />
      <fieldset disabled={busy} className="grid gap-3">
        {asset.type !== "generated" && asset.type !== "video" && (
          <div className="space-y-1.5">
            <Label htmlFor="edit-type">Type</Label>
            <select id="edit-type" value={type} onChange={(e) => setType(e.target.value as AssetType)} className={SELECT_CLASS}>
              {UPLOADABLE_ASSET_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="edit-description">Description</Label>
          <Textarea id="edit-description" value={description} onChange={(e) => setDescription(e.target.value)} rows={3} maxLength={500} />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="edit-tags">Tags</Label>
          <Input id="edit-tags" value={tags} onChange={(e) => setTags(e.target.value)} placeholder="Comma-separated" />
        </div>
      </fieldset>
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel} disabled={busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save"}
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
