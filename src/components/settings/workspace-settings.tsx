import { Lock } from "lucide-react";
import { PlatformBadge } from "@/components/shared/badges";
import { SectionCard } from "@/components/shared/section-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { INDUSTRIES, type Workspace } from "@/lib/types";

export function WorkspaceSettings({ workspace }: { workspace: Workspace }) {
  const industry = INDUSTRIES.find((i) => i.value === workspace.industry)?.label ?? workspace.industry;
  return (
    <SectionCard
      title="Workspace"
      description="Your brand profile. It shapes every AI recommendation."
      actions={
        <span className="inline-flex items-center gap-1.5 rounded-md bg-surface px-2 py-1 text-[11px] text-muted-foreground">
          <Lock className="size-3" /> Demo workspace — editing disabled
        </span>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Brand name" value={workspace.name} />
        <Field label="Handle" value={workspace.handle} />
        <Field label="Industry" value={industry} />
        <Field label="Location" value={workspace.location} />
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Description</Label>
          <Input readOnly value={workspace.description} className="text-muted-foreground" />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label>Connected platforms</Label>
          <div className="flex flex-wrap gap-2">
            {workspace.platforms.map((p) => (
              <PlatformBadge key={p} platform={p} />
            ))}
          </div>
        </div>
      </div>
    </SectionCard>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      <Input readOnly value={value} className="text-muted-foreground" />
    </div>
  );
}
