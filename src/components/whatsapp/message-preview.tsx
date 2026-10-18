import { ImageIcon } from "lucide-react";
import type { WaTemplate } from "@/lib/whatsapp/types";

/** A WhatsApp-style bubble showing exactly the text the approved template will deliver. */
export function MessagePreview({ template, body, mediaUrl }: { template: Pick<WaTemplate, "headerFormat" | "headerText" | "footer">; body: string; mediaUrl?: string | null }) {
  const media = template.headerFormat === "IMAGE" || template.headerFormat === "VIDEO" || template.headerFormat === "DOCUMENT";
  return (
    <div className="rounded-xl bg-[#e7f5dc] p-2 text-[13px] leading-snug text-[#111b21] shadow-sm dark:bg-[#1f3a2b] dark:text-[#e9edef]" data-testid="message-preview">
      {template.headerFormat === "TEXT" && template.headerText && <div className="px-1.5 pb-1 pt-1 font-semibold">{template.headerText}</div>}
      {media && (
        <div className="mb-1.5 flex h-32 items-center justify-center overflow-hidden rounded-lg bg-black/10 text-xs text-black/50 dark:text-white/50">
          {template.headerFormat === "IMAGE" && mediaUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- an arbitrary customer-supplied URL; no loader applies
            <img src={mediaUrl} alt="Header preview" className="h-full w-full object-cover" referrerPolicy="no-referrer" />
          ) : (
            <span className="flex items-center gap-1">
              <ImageIcon className="size-4" /> {template.headerFormat.toLowerCase()} {mediaUrl ? "attached" : "needed"}
            </span>
          )}
        </div>
      )}
      <div className="whitespace-pre-wrap px-1.5 py-0.5">{body}</div>
      {template.footer && <div className="px-1.5 pb-1 pt-0.5 text-[11px] opacity-60">{template.footer}</div>}
    </div>
  );
}
