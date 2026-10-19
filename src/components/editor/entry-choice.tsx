"use client";

import Link from "next/link";
import { ArrowRight, Film, Images, Sparkles } from "lucide-react";
import { useT } from "@/lib/i18n/client";
import { cn } from "@/lib/utils";

export type EditorKind = "video" | "photo";

const CARD = "group flex flex-col gap-3 rounded-xl border border-border bg-card p-5 text-left transition hover:border-primary/60 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** The first question: an AI-made video, the user's own video, or a video from their photos. */
export function EntryChoice({ onPick }: { onPick: (kind: EditorKind) => void }) {
  const t = useT();
  const options = [
    { kind: "video" as const, icon: Film, title: t("editor.entry.videoTitle"), body: t("editor.entry.videoBody") },
    { kind: "photo" as const, icon: Images, title: t("editor.entry.photosTitle"), body: t("editor.entry.photosBody") },
  ];
  return (
    <div className="space-y-5">
      <h2 className="text-xl font-semibold tracking-tight">{t("editor.entry.heading")}</h2>
      <div className="grid gap-4 md:grid-cols-3">
        {/* The AI generator already exists; this just takes the user there with a video selected. */}
        <Link href="/generator?contentType=video" className={CARD}>
          <Icon icon={Sparkles} />
          <Text title={t("editor.entry.aiTitle")} body={t("editor.entry.aiBody")} />
          <ArrowRight className="mt-auto size-4 text-muted-foreground transition group-hover:translate-x-1 group-hover:text-primary" />
        </Link>
        {options.map((o) => (
          <button key={o.kind} type="button" onClick={() => onPick(o.kind)} className={CARD}>
            <Icon icon={o.icon} />
            <Text title={o.title} body={o.body} />
            <ArrowRight className="mt-auto size-4 text-muted-foreground transition group-hover:translate-x-1 group-hover:text-primary" />
          </button>
        ))}
      </div>
    </div>
  );
}

function Icon({ icon: I }: { icon: typeof Film }) {
  return (
    <span className={cn("flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary")}>
      <I className="size-5" />
    </span>
  );
}

function Text({ title, body }: { title: string; body: string }) {
  return (
    <div>
      <div className="font-medium">{title}</div>
      <p className="mt-1 text-sm text-muted-foreground">{body}</p>
    </div>
  );
}
