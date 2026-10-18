"use client";

import { SectionCard } from "@/components/shared/section-card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n/client";

export interface ContextForm {
  description: string;
  tags: string;
}

/** Tags as the plan stores them: lower case words, no empties. */
export const parseTags = (raw: string) => raw.split(/[\n,]/).map((tag) => tag.trim().toLowerCase()).filter(Boolean).slice(0, 20);

/** What the video is about. Only used to suggest tips and memes; the footage itself is never analysed. */
export function ContextStep({ value, onChange }: { value: ContextForm; onChange: (next: ContextForm) => void }) {
  const t = useT();
  return (
    <SectionCard title={t("editor.context.title")} description={t("editor.context.description")}>
      <div className="grid gap-4 md:max-w-xl">
        <div className="grid gap-1.5">
          <Label htmlFor="editor-about">{t("editor.context.aboutLabel")}</Label>
          <Textarea id="editor-about" rows={3} maxLength={500} value={value.description} placeholder={t("editor.context.aboutPlaceholder")} onChange={(e) => onChange({ ...value, description: e.target.value })} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="editor-tags">{t("editor.context.tagsLabel")}</Label>
          <Input id="editor-tags" value={value.tags} placeholder={t("editor.context.tagsPlaceholder")} onChange={(e) => onChange({ ...value, tags: e.target.value })} />
        </div>
      </div>
    </SectionCard>
  );
}
