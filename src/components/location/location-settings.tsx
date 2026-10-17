"use client";

import { MapPinned } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SectionCard } from "@/components/shared/section-card";
import { LocationPicker, saveWorkspaceLocation, type LocationValue } from "./location-picker";

export function LocationSettings({ initial, confirmed, lockedReason }: { initial?: Partial<LocationValue>; confirmed: boolean; lockedReason?: string }) {
  const router = useRouter();
  return (
    <SectionCard title="Service area" description="Where your customers are. Trends, news, festivals and weather are fetched for this place and in these languages.">
      <div id="location" className="space-y-3">
        {!confirmed && <p className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-400">We guessed this from your city name. Confirm it to get hyper-local trends.</p>}
        {lockedReason && (
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <MapPinned className="size-3.5" /> {lockedReason}
          </p>
        )}
        <LocationPicker
          initial={initial}
          disabled={Boolean(lockedReason)}
          saveLabel={confirmed ? "Update area" : "Confirm area"}
          onSave={async (v) => {
            await saveWorkspaceLocation(v);
            toast.success("Service area saved");
            router.refresh();
          }}
        />
      </div>
    </SectionCard>
  );
}
