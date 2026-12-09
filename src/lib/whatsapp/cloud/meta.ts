/**
 * Meta WhatsApp Business Platform Cloud API (https://developers.facebook.com/docs/whatsapp/cloud-api).
 *
 * - Send: `POST /{version}/{phone-number-id}/messages` with a Bearer token and a `type: "template"` body
 *   (`template.name`, `template.language.code`, `components` with header media and body text parameters), or a
 *   `type: "text"` body (`text.body`) for inbox replies inside the customer's 24-hour service window.
 *   Success answers `{ messages: [{ id: "wamid..." }] }`; errors answer `{ error: { message, code, ... } }`.
 * - Templates: `GET /{waba-id}/message_templates?fields=name,language,category,status,components`, paged by cursor.
 * - Phone number: `GET /{phone-number-id}?fields=display_phone_number,verified_name,quality_rating`.
 * - Webhook subscription: `POST /{waba-id}/subscribed_apps`.
 *
 * Written to the documented contract and exercised only against stubbed `fetch`. It has never talked to the
 * live API; verify with a real WhatsApp Business Account and an approved template before relying on it.
 * The access token travels only in the Authorization header and is scrubbed from every error message.
 */
import { createHmac } from "node:crypto";
import type { MetaFailure } from "../errors";
import { countPlaceholders } from "../templates";
import type { WaHeaderFormat, WaTemplateSync } from "../types";
import { CloudError, type CloudClient, type CloudCredentials, type PhoneNumberInfo, type SendTemplateRequest, type SendTemplateResult, type SendTextRequest } from "./types";

export const DEFAULT_GRAPH_URL = "https://graph.facebook.com";
export const DEFAULT_GRAPH_VERSION = "v23.0";
const TIMEOUT_MS = 30_000;
const MAX_TEMPLATE_PAGES = 20;

export interface MetaClientOptions {
  baseUrl?: string;
  version?: string;
  /** When set, calls carry `appsecret_proof` (required if the Meta app enforces it). */
  appSecret?: string;
}

interface GraphErrorBody {
  error?: { message?: string; code?: number; error_subcode?: number; type?: string; error_data?: { details?: string } };
}

function scrub(text: string, token: string): string {
  return token ? text.split(token).join("[redacted]") : text;
}

/** The JSON body of a template send, exactly as Meta documents it. */
export function buildTemplatePayload(req: SendTemplateRequest) {
  const components: unknown[] = [];
  if (req.headerMedia) {
    const kind = req.headerMedia.format.toLowerCase();
    components.push({ type: "header", parameters: [{ type: kind, [kind]: { link: req.headerMedia.url } }] });
  }
  if (req.bodyValues.length > 0) components.push({ type: "body", parameters: req.bodyValues.map((text) => ({ type: "text", text })) });
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: req.to,
    type: "template",
    template: { name: req.templateName, language: { code: req.language }, ...(components.length ? { components } : {}) },
  };
}

/** The JSON body of a free-form text message. Link previews stay off: a reply should look exactly as typed. */
export function buildTextPayload(req: SendTextRequest) {
  return { messaging_product: "whatsapp", recipient_type: "individual", to: req.to, type: "text", text: { preview_url: false, body: req.body } };
}

interface RawComponent {
  type?: string;
  format?: string;
  text?: string;
}
interface RawTemplate {
  name?: string;
  language?: string;
  category?: string;
  status?: string;
  components?: RawComponent[];
}

/** One Meta template as Sitare stores it. Exported for tests. */
export function parseTemplate(raw: RawTemplate): WaTemplateSync | null {
  if (!raw.name || !raw.language) return null;
  const comps = raw.components ?? [];
  const header = comps.find((c) => c.type === "HEADER");
  const body = comps.find((c) => c.type === "BODY");
  const footer = comps.find((c) => c.type === "FOOTER");
  const format = header?.format?.toUpperCase();
  const headerFormat: WaHeaderFormat = format === "IMAGE" || format === "VIDEO" || format === "DOCUMENT" || format === "TEXT" ? format : "NONE";
  return {
    name: raw.name,
    language: raw.language,
    category: raw.category ?? "MARKETING",
    status: raw.status ?? "PENDING",
    headerFormat,
    headerText: headerFormat === "TEXT" ? (header?.text ?? "") : "",
    body: body?.text ?? "",
    footer: footer?.text ?? "",
    bodyVariables: countPlaceholders(body?.text ?? ""),
  };
}

export function createMetaCloudClient(opts: MetaClientOptions = {}): CloudClient {
  const base = `${opts.baseUrl ?? DEFAULT_GRAPH_URL}/${opts.version ?? DEFAULT_GRAPH_VERSION}`;

  async function call(creds: CloudCredentials, path: string, init: { method?: "GET" | "POST"; body?: unknown; query?: Record<string, string> } = {}): Promise<unknown> {
    const query = new URLSearchParams(init.query);
    if (opts.appSecret) query.set("appsecret_proof", createHmac("sha256", opts.appSecret).update(creds.accessToken).digest("hex"));
    const url = `${base}${path}${query.size ? `?${query}` : ""}`;
    let res: Response;
    try {
      res = await fetch(url, {
        method: init.method ?? "GET",
        headers: { authorization: `Bearer ${creds.accessToken}`, ...(init.body ? { "content-type": "application/json" } : {}) },
        body: init.body ? JSON.stringify(init.body) : undefined,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (err) {
      const why = err instanceof Error ? err.message : "network error";
      throw new CloudError({ message: scrub(`Could not reach WhatsApp: ${why}`, creds.accessToken), hadErrorBody: false, network: true });
    }
    const text = await res.text();
    let parsed: unknown;
    try {
      parsed = text ? JSON.parse(text) : {};
    } catch {
      parsed = undefined;
    }
    if (!res.ok) {
      const err = (parsed as GraphErrorBody | undefined)?.error;
      const failure: MetaFailure = {
        httpStatus: res.status,
        code: err?.code,
        message: scrub(err?.error_data?.details ? `${err.message ?? "WhatsApp error"} (${err.error_data.details})` : (err?.message ?? `WhatsApp answered HTTP ${res.status}`), creds.accessToken),
        hadErrorBody: Boolean(err),
      };
      throw new CloudError(failure);
    }
    if (parsed === undefined) throw new CloudError({ httpStatus: res.status, message: "WhatsApp returned an unreadable answer.", hadErrorBody: false, network: true });
    return parsed;
  }

  async function sendMessage(creds: CloudCredentials, payload: unknown): Promise<SendTemplateResult> {
    const r = (await call(creds, `/${encodeURIComponent(creds.phoneNumberId)}/messages`, { method: "POST", body: payload })) as { messages?: { id?: string }[] };
    const id = r.messages?.[0]?.id;
    // Meta accepted the HTTP call but gave no id: we cannot track it, and it may have been sent.
    if (!id) throw new CloudError({ message: "WhatsApp accepted the request but returned no message id.", hadErrorBody: false, network: true });
    return { messageId: id, raw: r };
  }

  return {
    provider: "meta",

    async validateConnection(creds): Promise<PhoneNumberInfo> {
      const r = (await call(creds, `/${encodeURIComponent(creds.phoneNumberId)}`, { query: { fields: "display_phone_number,verified_name,quality_rating" } })) as {
        display_phone_number?: string;
        verified_name?: string;
        quality_rating?: string;
      };
      return { displayPhone: r.display_phone_number ?? "", verifiedName: r.verified_name ?? "", qualityRating: r.quality_rating ?? null };
    },

    async subscribeApp(creds) {
      await call(creds, `/${encodeURIComponent(creds.wabaId)}/subscribed_apps`, { method: "POST", body: {} });
    },

    async listTemplates(creds) {
      const out: WaTemplateSync[] = [];
      let after: string | undefined;
      for (let page = 0; page < MAX_TEMPLATE_PAGES; page++) {
        const r = (await call(creds, `/${encodeURIComponent(creds.wabaId)}/message_templates`, {
          query: { fields: "name,language,category,status,components", limit: "100", ...(after ? { after } : {}) },
        })) as { data?: RawTemplate[]; paging?: { cursors?: { after?: string }; next?: string } };
        for (const raw of r.data ?? []) {
          const t = parseTemplate(raw);
          if (t) out.push(t);
        }
        // Follow our own cursor, never `paging.next`: that URL embeds an access token.
        after = r.paging?.next ? r.paging.cursors?.after : undefined;
        if (!after) break;
      }
      return out;
    },

    async sendTemplate(creds, req): Promise<SendTemplateResult> {
      return sendMessage(creds, buildTemplatePayload(req));
    },

    async sendText(creds, req): Promise<SendTemplateResult> {
      return sendMessage(creds, buildTextPayload(req));
    },
  };
}

/** Server-to-server exchange of the code Embedded Signup returns in the browser for a business token. */
export async function exchangeSignupCode(args: { code: string; appId: string; appSecret: string; baseUrl?: string; version?: string }): Promise<string> {
  const url = `${args.baseUrl ?? DEFAULT_GRAPH_URL}/${args.version ?? DEFAULT_GRAPH_VERSION}/oauth/access_token?${new URLSearchParams({ client_id: args.appId, client_secret: args.appSecret, code: args.code })}`;
  let res: Response;
  try {
    res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch {
    throw new CloudError({ message: "Could not reach WhatsApp to finish signup.", hadErrorBody: false, network: true });
  }
  const body = (await res.json().catch(() => ({}))) as { access_token?: string } & GraphErrorBody;
  if (!res.ok || !body.access_token) throw new CloudError({ httpStatus: res.status, code: body.error?.code, message: body.error?.message ? `WhatsApp refused the signup code: ${body.error.message}` : "WhatsApp refused the signup code.", hadErrorBody: Boolean(body.error) });
  return body.access_token;
}
