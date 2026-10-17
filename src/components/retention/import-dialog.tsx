"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useT } from "@/lib/i18n/client";
import { CSV_TEMPLATE } from "@/lib/retention/csv";
import { retentionApi } from "./api";

interface ImportResult {
  ready: number;
  created: number;
  updated: number;
  errors: Array<{ line: number; message: string }>;
}

interface ImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => Promise<void>;
}

export function ImportDialog({ open, onOpenChange, onImported }: ImportDialogProps) {
  const t = useT();
  const fileInput = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);

  const reset = () => {
    setCsv("");
    setFileName("");
    setPreview(null);
    if (fileInput.current) fileInput.current.value = "";
  };

  const close = (next: boolean) => {
    if (!next) reset();
    onOpenChange(next);
  };

  const pick = async (file: File | undefined) => {
    if (!file) return;
    setBusy(true);
    setPreview(null);
    try {
      const text = await file.text();
      setCsv(text);
      setFileName(file.name);
      setPreview(await retentionApi<ImportResult>("POST", "/import", { csv: text, dryRun: true }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("retention.import.couldNotRead"));
      reset();
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    setBusy(true);
    try {
      const result = await retentionApi<ImportResult>("POST", "/import", { csv });
      toast.success(
        result.errors.length
          ? t("retention.import.doneSkipped", { created: result.created, updated: result.updated, skipped: result.errors.length })
          : t("retention.import.done", { created: result.created, updated: result.updated }),
      );
      await onImported();
      close(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("retention.import.failed"));
    } finally {
      setBusy(false);
    }
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([CSV_TEMPLATE + "\n"], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "patients-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t("retention.import.title")}</DialogTitle>
          <DialogDescription>{t("retention.import.description")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Button variant="outline" size="sm" onClick={downloadTemplate}>
            <Download className="size-4" /> {t("retention.import.downloadTemplate")}
          </Button>
          <input ref={fileInput} type="file" accept=".csv,text/csv" onChange={(e) => pick(e.target.files?.[0])} className="block w-full text-sm file:mr-3 file:rounded-xl file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs" aria-label={t("retention.import.fileLabel")} />

          {busy && !preview && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> {t("retention.import.checking", { file: fileName || t("retention.import.fileFallback") })}
            </p>
          )}

          {preview && (
            <div className="rounded-xl border border-border p-3 text-sm">
              <p className="flex items-center gap-2 font-medium">
                <FileSpreadsheet className="size-4 text-primary" /> {preview.ready === 1 ? t("retention.import.readyOne") : t("retention.import.readyMany", { n: preview.ready })}
                {preview.errors.length > 0 && <span className="text-destructive">{t("retention.import.toFix", { n: preview.errors.length })}</span>}
              </p>
              {preview.errors.length > 0 && (
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                  {preview.errors.slice(0, 50).map((e) => (
                    <li key={`${e.line}:${e.message}`}>
                      <b>{t("retention.import.line", { n: e.line })}</b> {e.message}
                    </li>
                  ))}
                  {preview.errors.length > 50 && <li>{t("retention.import.more", { n: preview.errors.length - 50 })}</li>}
                </ul>
              )}
              {preview.errors.length > 0 && preview.ready > 0 && <p className="mt-2 text-xs text-muted-foreground">{t("retention.import.skippedNote")}</p>}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            {t("common.cancel")}
          </Button>
          <Button onClick={runImport} disabled={busy || !preview || preview.ready === 0}>
            {busy && preview && <Loader2 className="size-4 animate-spin" />} {preview?.ready ? t("retention.import.actionCount", { n: preview.ready }) : t("retention.import.action")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
