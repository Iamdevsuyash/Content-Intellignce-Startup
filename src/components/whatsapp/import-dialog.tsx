"use client";

import { useRef, useState } from "react";
import { Download, FileSpreadsheet, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { CONTACTS_CSV_TEMPLATE } from "@/lib/whatsapp/import";
import type { ImportReport } from "@/lib/whatsapp/contacts";
import { waApi } from "./api";

interface ImportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onImported: () => Promise<void>;
}

export function ImportDialog({ open, onOpenChange, onImported }: ImportDialogProps) {
  const fileInput = useRef<HTMLInputElement>(null);
  const [csv, setCsv] = useState("");
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<ImportReport | null>(null);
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
      setPreview(await waApi<ImportReport>("POST", "/contacts/import", { csv: text, dryRun: true }));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not read that file");
      reset();
    } finally {
      setBusy(false);
    }
  };

  const run = async () => {
    setBusy(true);
    try {
      const r = await waApi<ImportReport>("POST", "/contacts/import", { csv });
      toast.success(`${r.created} added, ${r.updated} updated${r.errors.length ? `, ${r.errors.length} rows skipped` : ""}`);
      await onImported();
      close(false);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Import failed");
    } finally {
      setBusy(false);
    }
  };

  const downloadTemplate = () => {
    const url = URL.createObjectURL(new Blob([CONTACTS_CSV_TEMPLATE + "\n"], { type: "text/csv" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "whatsapp-contacts-template.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Import contacts</DialogTitle>
          <DialogDescription>
            Upload a CSV with a name and a phone column. Add a <b>consent</b> column with “yes” only for people who agreed to receive marketing on WhatsApp: blank means not recorded, and those contacts are never messaged. Numbers already in your list are updated, and an opt-out is never undone.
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
              <p className="flex flex-wrap items-center gap-x-2 font-medium">
                <FileSpreadsheet className="size-4 text-primary" /> {preview.ready} contact{preview.ready === 1 ? "" : "s"} ready
                <span className="text-xs font-normal text-muted-foreground">({preview.optedIn} marked as agreed to marketing)</span>
                {preview.errors.length > 0 && <span className="text-destructive">{preview.errors.length} to fix</span>}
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
              {preview.errors.length > 0 && preview.ready > 0 && <p className="mt-2 text-xs text-muted-foreground">Rows with problems are skipped; the rest are imported.</p>}
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => close(false)}>
            Cancel
          </Button>
          <Button onClick={run} disabled={busy || !preview || preview.ready === 0}>
            {busy && preview && <Loader2 className="size-4 animate-spin" />} {preview?.ready ? `Import ${preview.ready}` : "Import"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
