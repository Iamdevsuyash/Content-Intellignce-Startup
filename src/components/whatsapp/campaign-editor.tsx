"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { renderTemplate, resolveVariables } from "@/lib/whatsapp/templates";
import type { Audience, VariableSpec, WaCampaign, WaContact, WaTemplate } from "@/lib/whatsapp/types";
import { waApi } from "./api";
import { MessagePreview } from "./message-preview";

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

const SOURCE_LABEL: Record<VariableSpec["source"], string> = {
  "contact.firstName": "Customer's first name",
  "contact.name": "Customer's full name",
  "contact.phone": "Customer's phone number",
  "contact.meta": "A custom detail of the customer",
  literal: "The same text for everyone",
};

interface EditorProps {
  /** The draft being edited, or null for a new campaign. */
  campaign: WaCampaign | null;
  open: boolean;
  templates: WaTemplate[];
  contacts: WaContact[];
  onOpenChange: (open: boolean) => void;
  /** Called with the saved campaign's id; `review` asks the page to open the review step next. */
  onSaved: (id: string, review: boolean) => Promise<void>;
}

export function CampaignEditor(props: EditorProps) {
  return (
    <Dialog open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl">
        <EditorForm {...props} />
      </DialogContent>
    </Dialog>
  );
}

function EditorForm({ campaign, templates, contacts, onOpenChange, onSaved }: EditorProps) {
  const approved = useMemo(() => templates.filter((t) => t.status === "APPROVED"), [templates]);
  const [title, setTitle] = useState(campaign?.title ?? "");
  const [templateId, setTemplateId] = useState(campaign?.templateId ?? approved[0]?.id ?? "");
  const template = templates.find((t) => t.id === templateId) ?? null;
  const [variables, setVariables] = useState<VariableSpec[]>(() => campaign?.variables ?? defaultVariables(template));
  const [mediaUrl, setMediaUrl] = useState(campaign?.mediaUrl ?? "");
  const [audience, setAudience] = useState<Audience>(campaign?.audience ?? { type: "all" });
  const [saving, setSaving] = useState(false);

  const tags = useMemo(() => [...new Set(contacts.filter((c) => c.consentStatus === "opted_in").flatMap((c) => c.tags))].sort(), [contacts]);
  const sample = contacts.find((c) => c.consentStatus === "opted_in" && !c.optedOutAt) ?? null;

  const chooseTemplate = (id: string) => {
    setTemplateId(id);
    setVariables(defaultVariables(templates.find((t) => t.id === id) ?? null));
  };
  const setVar = (i: number, patch: Partial<VariableSpec>) => setVariables((v) => v.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const preview = useMemo(() => {
    if (!template) return "";
    const filled = sample ? resolveVariables(variables, sample) : null;
    return renderTemplate(template.body, filled?.ok ? filled.values : variables.map((v, i) => (v.source === "literal" && v.value ? v.value : `{{${i + 1}}}`)));
  }, [template, variables, sample]);

  const needsMedia = template && ["IMAGE", "VIDEO", "DOCUMENT"].includes(template.headerFormat);

  const save = async (review: boolean) => {
    const body = { title, templateId, variables, mediaUrl: mediaUrl.trim() || null, audience };
    setSaving(true);
    try {
      const saved = campaign ? await waApi<WaCampaign>("PATCH", `/campaigns/${campaign.id}`, body) : await waApi<WaCampaign>("POST", "/campaigns", body);
      toast.success(campaign ? "Draft updated" : "Draft saved");
      await onSaved(saved.id, review);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Could not save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <DialogHeader>
        <DialogTitle>{campaign ? "Edit campaign" : "New campaign"}</DialogTitle>
        <DialogDescription>Pick an approved template, fill its variables, choose who gets it, then review before anything is sent.</DialogDescription>
      </DialogHeader>

      <div className="grid gap-6 md:grid-cols-[1fr_280px]">
        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="wcm-title">Campaign title</Label>
            <Input id="wcm-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Diwali offer" autoFocus />
            <p className="text-[11px] text-muted-foreground">For your own reference; customers never see it.</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="wcm-template">Approved template</Label>
            <select id="wcm-template" className={SELECT_CLASS} value={templateId} onChange={(e) => chooseTemplate(e.target.value)}>
              {approved.length === 0 && <option value="">No approved templates</option>}
              {approved.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name} ({t.language}, {t.category.toLowerCase()})
                </option>
              ))}
            </select>
            {template && <p className="text-[11px] text-muted-foreground">The wording is fixed by the template WhatsApp approved. Your campaign supplies what fills its variables.</p>}
          </div>

          {template && variables.map((v, i) => (
            <div key={i} className="rounded-md border border-border p-3">
              <Label className="text-xs">Variable {`{{${i + 1}}}`}</Label>
              <div className="mt-1.5 grid gap-2 sm:grid-cols-2">
                <select className={SELECT_CLASS} value={v.source} onChange={(e) => setVar(i, { source: e.target.value as VariableSpec["source"], value: "" })} aria-label={`Source of variable ${i + 1}`}>
                  {(Object.keys(SOURCE_LABEL) as VariableSpec["source"][]).map((s) => (
                    <option key={s} value={s}>
                      {SOURCE_LABEL[s]}
                    </option>
                  ))}
                </select>
                {(v.source === "literal" || v.source === "contact.meta") && <Input value={v.value} onChange={(e) => setVar(i, { value: e.target.value })} placeholder={v.source === "literal" ? "20% off this week" : "Detail name, e.g. city"} maxLength={200} aria-label={`Value of variable ${i + 1}`} />}
                {v.source !== "literal" && <Input value={v.fallback ?? ""} onChange={(e) => setVar(i, { fallback: e.target.value })} placeholder="If missing, use… (optional)" maxLength={200} aria-label={`Fallback of variable ${i + 1}`} className={v.source === "contact.meta" ? "sm:col-span-2" : ""} />}
              </div>
            </div>
          ))}

          {needsMedia && (
            <div className="space-y-1.5">
              <Label htmlFor="wcm-media">Header {template.headerFormat.toLowerCase()} link</Label>
              <Input id="wcm-media" value={mediaUrl} onChange={(e) => setMediaUrl(e.target.value)} placeholder="https://…/offer.jpg" inputMode="url" />
              <p className="text-[11px] text-muted-foreground">A public https link to the {template.headerFormat.toLowerCase()} WhatsApp should show. Meta fetches it when the message is sent.</p>
            </div>
          )}

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium">Who receives it</legend>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" checked={audience.type === "all"} onChange={() => setAudience({ type: "all" })} /> All contacts who agreed to marketing
            </label>
            <label className="flex items-center gap-2 text-sm">
              <input type="radio" checked={audience.type === "tags"} onChange={() => setAudience({ type: "tags", tags: audience.type === "tags" ? audience.tags : [] })} disabled={tags.length === 0} /> Only contacts with a tag
              {tags.length === 0 && <span className="text-xs text-muted-foreground">(add tags to your contacts first)</span>}
            </label>
            {audience.type === "tags" && (
              <div className="flex flex-wrap gap-2 pl-6">
                {tags.map((t) => {
                  const on = audience.tags.includes(t);
                  return (
                    <button key={t} type="button" onClick={() => setAudience({ type: "tags", tags: on ? audience.tags.filter((x) => x !== t) : [...audience.tags, t] })} className={`rounded-full border px-2.5 py-0.5 text-xs ${on ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground"}`} aria-pressed={on}>
                      {t}
                    </button>
                  );
                })}
              </div>
            )}
            <p className="text-[11px] text-muted-foreground">Contacts without recorded consent, and anyone who opted out, are always left out.</p>
          </fieldset>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-muted-foreground">Preview{sample ? ` (as ${sample.name.split(" ")[0]} would see it)` : ""}</div>
          {template ? <MessagePreview template={template} body={preview} mediaUrl={mediaUrl} /> : <p className="rounded-md border border-dashed border-border p-4 text-xs text-muted-foreground">Choose an approved template to see the message.</p>}
        </div>
      </div>

      <DialogFooter>
        <Button variant="outline" onClick={() => onOpenChange(false)}>
          Cancel
        </Button>
        <Button variant="outline" onClick={() => save(false)} disabled={saving || !title.trim() || !template}>
          Save draft
        </Button>
        <Button onClick={() => save(true)} disabled={saving || !title.trim() || !template}>
          {saving && <Loader2 className="size-4 animate-spin" />} Save and review
        </Button>
      </DialogFooter>
    </>
  );
}

function defaultVariables(template: WaTemplate | null): VariableSpec[] {
  if (!template) return [];
  return Array.from({ length: template.bodyVariables }, (_, i) => (i === 0 ? { source: "contact.firstName", value: "", fallback: "there" } : { source: "literal", value: "" }));
}
