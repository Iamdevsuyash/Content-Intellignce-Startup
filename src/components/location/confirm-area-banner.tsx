"use client";

import { MapPinned } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { LocationPicker, saveWorkspaceLocation, type LocationValue } from "./location-picker";

/** One-time banner on the Trends page for workspaces whose service area was only guessed. */
export function ConfirmAreaBanner({ initial, canEdit }: { initial?: Partial<LocationValue>; canEdit: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 p-4 text-sm" role="region" aria-label="Confirm your area">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex items-center gap-2">
          <MapPinned className="size-4 shrink-0 text-amber-600" />
          <span>
            <strong>Confirm your area</strong>
            {initial?.city ? ` (we think: ${initial.city})` : ""}. Add your PIN code and customer languages to get trends for your neighbourhood.
          </span>
        </p>
        {canEdit && (
          <Button size="sm" variant={open ? "ghost" : "default"} onClick={() => setOpen((o) => !o)}>
            {open ? "Close" : "Confirm area"}
          </Button>
        )}
      </div>
      {open && (
        <div className="mt-4 border-t border-amber-500/20 pt-4">
          <LocationPicker
            initial={initial}
            onSave={async (v) => {
              await saveWorkspaceLocation(v);
              toast.success("Service area saved");
              router.refresh();
            }}
          />
        </div>
      )}
    </div>
  );
}
