"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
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
      toast.error(err instanceof Error ? err.message : "Couldn't read that file");
      reset();
    } finally {
      setBusy(false);
    }
  };

  const runImport = async () => {
    setBusy(true);
    try {
      const result = await retentionApi<ImportResult>("POST", "/import", { csv });
      toast.success(`${result.created} added, ${result.updated} updated${result.errors.length ? `, ${result.errors.length} skipped` : ""}`);
      await onImported();
      close(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed");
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
          <DialogTitle>Import patients</DialogTitle>
          <DialogDescription>
            Export your spreadsheet as CSV. Needed columns: <b>name</b> and <b>phone</b>. Optional: language (en/hi), treatment, last visit, follow up, appointment, recall days, consent. Dates are day first
            (14/10/2026). Numbers already in the list are updated, and anyone who opted out stays opted out.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <Button variant="outline" size="sm" onClick={downloadTemplate}>
            <Download className="size-4" /> Download template
          </Button>
          <input ref={fileInput} type="file" accept=".csv,text/csv" onChange={(e) => pick(e.target.files?.[0])} className="block w-full text-sm file:mr-3 file:rounded-md file:border file:border-border file:bg-surface file:px-3 file:py-1.5 file:text-xs" aria-label="CSV file" />

          {busy && !preview && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Checking {fileName || "file"}…
            </p>
          )}

          {preview && (
            <div className="rounded-md border border-border p-3 text-sm">
              <p className="flex items-center gap-2 font-medium">
                <FileSpreadsheet className="size-4 text-primary" /> {preview.ready} {preview.ready === 1 ? "person" : "people"} ready to import
                {preview.errors.length > 0 && <span className="text-destructive">· {preview.errors.length} to fix</span>}
              </p>
              {preview.errors.length > 0 && (
                <ul className="mt-2 max-h-40 space-y-1 overflow-y-auto text-xs text-muted-foreground">
                  {preview.errors.slice(0, 50).map((e) => (
                    <li key={`${e.line}:${e.message}`}>
                      <b>Line {e.line}:</b> {e.message}
                    </li>
                  ))}
                  {preview.errors.length > 50 && <li>…and {preview.errors.length - 50} more</li>}
                </ul>
              )}
              {preview.errors.length > 0 && preview.ready > 0 && <p className="mt-2 text-xs text-muted-foreground">Rows with problems are skipped; the rest import.</p>}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button onClick={runImport} disabled={busy || !preview || preview.ready === 0}>
            {busy && preview && <Loader2 className="size-4 animate-spin" />} Import {preview?.ready ? preview.ready : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
