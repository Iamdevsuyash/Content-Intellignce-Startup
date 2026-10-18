"use client";

import { MapPinned } from "lucide-react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SectionCard } from "@/components/shared/section-card";
import { useT } from "@/lib/i18n/client";
import { LocationPicker, saveWorkspaceLocation, type LocationValue } from "./location-picker";

export function LocationSettings({ initial, confirmed, guessedFrom, lockedReason }: { initial?: Partial<LocationValue>; confirmed: boolean; guessedFrom: "pincode" | "city"; lockedReason?: string }) {
  const router = useRouter();
  const t = useT();
  return (
    <SectionCard title={t("settings.area.title")} description={t("settings.area.description")}>
      <div id="service-area" className="space-y-3">
        {!confirmed && (
          <p className="rounded-md border border-amber-500/30 bg-amber-500/10 p-2.5 text-xs text-amber-700 dark:text-amber-400">
            {t(guessedFrom === "pincode" ? "settings.area.guessedFromPin" : "settings.area.guessedFromCity")}
          </p>
        )}
        {lockedReason && (
          <p className="text-muted-foreground flex items-center gap-1.5 text-xs">
            <MapPinned className="size-3.5" /> {lockedReason}
          </p>
        )}
        <LocationPicker
          initial={initial}
          disabled={Boolean(lockedReason)}
          saveLabel={t(confirmed ? "settings.area.update" : "settings.area.confirm")}
          onSave={async (v) => {
            await saveWorkspaceLocation(v);
            toast.success(t("settings.area.saved"));
            router.refresh();
          }}
        />
      </div>
    </SectionCard>
  );
}
