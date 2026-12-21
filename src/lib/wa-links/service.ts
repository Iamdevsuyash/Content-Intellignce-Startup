/**
 * Making a post's link and following one. The store and the business lookup are passed in, so the
 * rules are tested without a database or a request.
 */
import { countsAsTap, linkLabel, newCode, prefillMessage, waNumber, waUrl, type TapRequest } from "./rules";
import { DuplicateWaLinkError, type WaLinkStore } from "./store";
import type { WaLink, WaLinkLanguage } from "./types";

export interface LinkRequest {
  workspaceId: string;
  generationId: string;
  topic: string;
  language: WaLinkLanguage;
}

/** The post's link, made the first time it is asked for. Two requests at once still end with one link. */
export async function getOrCreateLink(store: WaLinkStore, req: LinkRequest, makeCode: () => string = newCode): Promise<WaLink> {
  const existing = await store.findByGeneration(req.workspaceId, req.generationId);
  if (existing) return existing;
  const label = linkLabel(req.topic);
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = makeCode();
    try {
      return await store.create({ workspaceId: req.workspaceId, generationId: req.generationId, code, label, message: prefillMessage(label, code, req.language) });
    } catch (err) {
      if (!(err instanceof DuplicateWaLinkError)) throw err;
      // Either another request made this post's link first, or the code was taken: use theirs, or try a new code.
      const raced = await store.findByGeneration(req.workspaceId, req.generationId);
      if (raced) return raced;
    }
  }
  throw new Error("Could not make a WhatsApp link");
}

export type FollowResult =
  | { kind: "redirect"; location: string; counted: boolean }
  /** No such link (or a malformed code). */
  | { kind: "not_found" }
  /** The link exists but the business has no WhatsApp number to open a chat with. */
  | { kind: "no_number" };

export interface FollowDeps {
  store: WaLinkStore;
  /** The business's current WhatsApp number (or phone), read at tap time so a changed number still works. */
  numberFor: (workspaceId: string) => Promise<string | null>;
  now?: Date;
}

/** A tap on `/w/<code>`: count it if it is a person, then send them to the chat. */
export async function followLink(code: string, request: TapRequest, deps: FollowDeps): Promise<FollowResult> {
  const link = await deps.store.findByCode(code);
  if (!link) return { kind: "not_found" };
  const raw = await deps.numberFor(link.workspaceId);
  const number = raw ? waNumber(raw) : null;
  if (!number) return { kind: "no_number" };
  const counted = countsAsTap(request);
  if (counted) await deps.store.recordClick(code, deps.now ?? new Date());
  return { kind: "redirect", location: waUrl(number, link.message), counted };
}
