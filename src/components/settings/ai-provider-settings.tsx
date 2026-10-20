"use client";

import { CheckCircle2, KeyRound, Loader2, Lock, PlugZap, ShieldCheck, Trash2, XCircle } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { providerLabel } from "@/components/shared/ai-meta";
import { SectionCard } from "@/components/shared/section-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { aiHeaders, DEFAULT_BROWSER_AI_SETTINGS, loadAISettings, saveAISettings, type BrowserAISettings } from "@/lib/ai/browser";
import { cn } from "@/lib/utils";

interface ServerConfig {
  provider: string;
  model: string;
  source: "request" | "workspace" | "env" | "default";
  hasKey: boolean;
  keyCount: number;
  keyHint: string | null;
  mockFallback: boolean;
  envProviders: string[];
  /** Set when the workspace's stored key cannot be read (wrong server key, altered value). */
  secretError?: string | null;
}

type SecretProvider = "anthropic" | "openai" | "gemini";

/** What the server says about the workspace's own keys: never the keys themselves. */
interface WorkspaceKeys {
  secrets: { provider: SecretProvider; last4: string; updatedAt: string }[];
  canStore: boolean;
  canManage: boolean;
  browserKeysAllowed: boolean;
}

const SECRET_PROVIDERS: { id: SecretProvider; label: string; hint: string }[] = [
  { id: "anthropic", label: "Claude (Anthropic)", hint: "sk-ant-…" },
  { id: "openai", label: "OpenAI", hint: "sk-…" },
  { id: "gemini", label: "Gemini (Google)", hint: "AIza…" },
];

interface TestResult {
  okay: boolean;
  provider?: string;
  model?: string;
  latencyMs: number;
  reply?: string;
  error?: string;
}

const MODEL_HINT: Record<BrowserAISettings["provider"], string> = {
  auto: "Uses the provider's default model",
  anthropic: "claude-sonnet-5",
  openai: "gpt-5",
  gemini: "gemini-3.8-flash",
  mock: "sitare-mock-v1",
};

export function AIProviderSettings({ lockedReason }: { lockedReason?: string }) {
  const [settings, setSettings] = useState<BrowserAISettings>(DEFAULT_BROWSER_AI_SETTINGS);
  const [saved, setSaved] = useState<BrowserAISettings>(DEFAULT_BROWSER_AI_SETTINGS);
  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<TestResult | null>(null);
  const [keys, setKeys] = useState<WorkspaceKeys | null>(null);
  const [drafts, setDrafts] = useState<Partial<Record<SecretProvider, string>>>({});
  const [busyKey, setBusyKey] = useState<SecretProvider | null>(null);

  const refreshConfig = useCallback(async () => {
    try {
      const res = await fetch("/api/ai/config", { headers: aiHeaders() });
      const json = (await res.json()) as { data: ServerConfig };
      setConfig(json.data);
    } catch {
      setConfig(null);
    }
  }, []);

  const refreshKeys = useCallback(async () => {
    try {
      const res = await fetch("/api/ai/secrets", { cache: "no-store" });
      const json = (await res.json()) as { data?: WorkspaceKeys };
      setKeys(res.ok && json.data ? json.data : null);
    } catch {
      setKeys(null);
    }
  }, []);

  useEffect(() => {
    // Defer to a callback so the localStorage read happens after hydration.
    const t = setTimeout(() => {
      const s = loadAISettings();
      setSettings(s);
      setSaved(s);
      void refreshConfig();
      void refreshKeys();
    }, 0);
    return () => clearTimeout(t);
  }, [refreshConfig, refreshKeys]);

  const changeKey = async (provider: SecretProvider, action: "save" | "clear") => {
    setBusyKey(provider);
    try {
      const res =
        action === "save"
          ? await fetch("/api/ai/secrets", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider, apiKey: drafts[provider] ?? "" }) })
          : await fetch(`/api/ai/secrets?provider=${provider}`, { method: "DELETE" });
      const json = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) throw new Error(json.error ?? "Something went wrong");
      setDrafts((d) => ({ ...d, [provider]: "" }));
      setTest(null);
      toast.success(action === "save" ? "Key saved. It is stored encrypted and will not be shown again." : "Key removed");
      await Promise.all([refreshKeys(), refreshConfig()]);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Something went wrong");
    } finally {
      setBusyKey(null);
    }
  };

  const dirty = JSON.stringify(settings) !== JSON.stringify(saved);

  const save = async () => {
    saveAISettings(settings);
    setSaved(settings);
    setTest(null);
    toast.success("AI settings saved in this browser");
    await refreshConfig();
  };

  const reset = async () => {
    saveAISettings(DEFAULT_BROWSER_AI_SETTINGS);
    setSettings(DEFAULT_BROWSER_AI_SETTINGS);
    setSaved(DEFAULT_BROWSER_AI_SETTINGS);
    setTest(null);
    await refreshConfig();
  };

  const runTest = async () => {
    setTesting(true);
    setTest(null);
    try {
      const res = await fetch("/api/ai/config", { method: "POST", headers: aiHeaders() });
      const json = (await res.json()) as { data: TestResult };
      setTest(json.data);
    } catch (err) {
      setTest({ okay: false, error: err instanceof Error ? err.message : "Request failed", latencyMs: 0 });
    } finally {
      setTesting(false);
    }
  };

  const keyCount = settings.apiKey.split(",").filter((k) => k.trim()).length;

  return (
    <div id="ai" className="scroll-mt-20">
      <SectionCard title="AI provider" description="NexoraLabsAI is provider-agnostic. Plug in Claude, Gemini or OpenAI — swap models or rotate keys any time without redeploying.">
        <div className="space-y-5">
          <div className="rounded-2xl border border-border bg-surface p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <PlugZap className="size-3.5" /> Active configuration
            </div>
            {config ? (
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <Info label="Provider" value={providerLabel(config.provider)} />
                <Info label="Model" value={config.model} mono />
                <Info label="Resolved from" value={config.source === "request" ? "Browser settings" : config.source === "workspace" ? "Workspace key" : config.source === "env" ? "Server environment" : "Default (offline mock)"} />
                <Info label="API key" value={config.hasKey ? `${config.keyHint ?? "configured"}${config.keyCount > 1 ? ` · ${config.keyCount} keys in rotation` : ""}` : "None — offline mock output"} mono={config.hasKey} />
                <div className="sm:col-span-2 text-xs text-muted-foreground">
                  Server env keys: {config.envProviders.length ? config.envProviders.map(providerLabel).join(", ") : "none"} · Mock fallback {config.mockFallback ? "on" : "off"}
                </div>
              </div>
            ) : (
              <div className="text-xs text-muted-foreground">Loading…</div>
            )}
            {config?.secretError && <p className="mt-3 rounded-xl border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">{config.secretError}</p>}
          </div>

          <WorkspaceKeysBlock keys={keys} drafts={drafts} setDrafts={setDrafts} busyKey={busyKey} locked={lockedReason} onChange={changeKey} />

          <div className="space-y-1 border-t border-border pt-4">
            <h3 className="text-sm font-medium">Browser key (demo and development)</h3>
            <p className="text-xs text-muted-foreground">
              {keys?.secrets.length && !keys.browserKeysAllowed
                ? "This workspace has its own key, so a key entered here is ignored for that provider. Model and provider choices still apply."
                : "Optional. Kept only in this browser and sent with each request to your NexoraLabsAI server. Prefer a workspace key above for anything real."}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Provider</Label>
              <Select value={settings.provider} onValueChange={(v) => setSettings({ ...settings, provider: v as BrowserAISettings["provider"] })}>
                <SelectTrigger className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="auto">Auto (server default)</SelectItem>
                  <SelectItem value="anthropic">Claude (Anthropic)</SelectItem>
                  <SelectItem value="openai">OpenAI</SelectItem>
                  <SelectItem value="gemini">Gemini (Google)</SelectItem>
                  <SelectItem value="mock">Offline mock</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ai-model">Model</Label>
              <Input id="ai-model" value={settings.model} onChange={(e) => setSettings({ ...settings, model: e.target.value })} placeholder={MODEL_HINT[settings.provider]} disabled={settings.provider === "auto" || settings.provider === "mock"} className="font-mono text-xs" />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="ai-key" className="flex items-center gap-1.5">
                <KeyRound className="size-3.5" /> API key{keyCount > 1 ? `s (${keyCount} in rotation)` : ""}
              </Label>
              <Input id="ai-key" type="password" autoComplete="off" value={settings.apiKey} onChange={(e) => setSettings({ ...settings, apiKey: e.target.value })} placeholder="sk-… (comma-separate several keys to rotate them)" disabled={settings.provider === "auto" || settings.provider === "mock"} className="font-mono text-xs" />
              <p className="text-xs text-muted-foreground">Multiple keys are round-robined; a key that returns 429 or 401 is cooled down automatically and the next one is used.</p>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="ai-base">
                Base URL <span className="font-normal text-muted-foreground">(optional — proxies / OpenAI-compatible gateways)</span>
              </Label>
              <Input id="ai-base" value={settings.baseUrl} onChange={(e) => setSettings({ ...settings, baseUrl: e.target.value })} placeholder="https://…" disabled={settings.provider === "auto" || settings.provider === "mock"} className="font-mono text-xs" />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={save} disabled={!dirty}>
              Save settings
            </Button>
            <Button variant="outline" onClick={runTest} disabled={testing || dirty} className="gap-1.5">
              {testing ? <Loader2 className="size-4 animate-spin" /> : <PlugZap className="size-4" />}
              Test connection
            </Button>
            <Button variant="ghost" onClick={reset} className="text-muted-foreground">
              Reset
            </Button>
            {dirty && <span className="text-xs text-muted-foreground">Save before testing.</span>}
          </div>

          {test && (
            <div className={cn("flex items-start gap-2 rounded-xl border px-3 py-2.5 text-xs", test.okay ? "border-success/40 bg-success/10 text-success" : "border-destructive/40 bg-destructive/10 text-destructive")}>
              {test.okay ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <XCircle className="mt-0.5 size-4 shrink-0" />}
              <div>
                {test.okay ? (
                  <>
                    Connected to {providerLabel(test.provider ?? "")} ({test.model}) in {(test.latencyMs / 1000).toFixed(1)}s. Reply: &ldquo;{test.reply}&rdquo;
                  </>
                ) : (
                  <>{test.error ?? "Connection failed"}. The app keeps working with deterministic offline output.</>
                )}
              </div>
            </div>
          )}

          <p className="flex items-start gap-2 text-xs text-muted-foreground">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" />
            Workspace keys are encrypted on the server and never sent to the browser. A key entered in the browser section stays in this browser and travels as a request header to your own NexoraLabsAI server; it is never stored server-side. Deployments can also set keys as environment variables (see .env.example).
          </p>
        </div>
      </SectionCard>
    </div>
  );
}

function WorkspaceKeysBlock({
  keys,
  drafts,
  setDrafts,
  busyKey,
  locked,
  onChange,
}: {
  keys: WorkspaceKeys | null;
  drafts: Partial<Record<SecretProvider, string>>;
  setDrafts: (updater: (d: Partial<Record<SecretProvider, string>>) => Partial<Record<SecretProvider, string>>) => void;
  busyKey: SecretProvider | null;
  locked?: string;
  onChange: (provider: SecretProvider, action: "save" | "clear") => void;
}) {
  if (!keys) return null;
  const readOnly = !keys.canManage || Boolean(locked);
  const disabled = readOnly || !keys.canStore;
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-medium">Workspace keys</h3>
        {readOnly && <Lock className="size-3.5 text-muted-foreground" aria-label={locked ?? "Only owners can change keys"} />}
      </div>
      <p className="text-xs text-muted-foreground">
        Stored encrypted on the server and used for everyone in this workspace. Keys are write-only: once saved they are never shown again, only the last four characters.
        {readOnly ? " Only the account owner can change them." : ""}
      </p>
      {!keys.canStore && <p className="rounded-xl border border-border bg-surface px-3 py-2 text-xs text-muted-foreground">Storing keys is not set up on this server (AI_SECRETS_KEY is missing). Use environment variables for now.</p>}
      <div className="space-y-2">
        {SECRET_PROVIDERS.map((p) => {
          const stored = keys.secrets.find((s) => s.provider === p.id);
          const busy = busyKey === p.id;
          return (
            <div key={p.id} className="grid items-center gap-2 rounded-2xl border border-border p-3 sm:grid-cols-[10rem_1fr_auto]">
              <div>
                <div className="text-sm font-medium">{p.label}</div>
                <div className="text-xs text-muted-foreground">{stored ? `Set · …${stored.last4}` : "Not set"}</div>
              </div>
              <Input
                aria-label={`${p.label} API key`}
                type="password"
                autoComplete="off"
                value={drafts[p.id] ?? ""}
                onChange={(e) => setDrafts((d) => ({ ...d, [p.id]: e.target.value }))}
                placeholder={stored ? "•••••••• (enter a new key to replace)" : p.hint}
                disabled={disabled || busy}
                className="font-mono text-xs"
              />
              <div className="flex gap-2">
                <Button size="sm" onClick={() => onChange(p.id, "save")} disabled={disabled || busy || (drafts[p.id] ?? "").trim().length < 8} className="gap-1.5">
                  {busy ? <Loader2 className="size-3.5 animate-spin" /> : <KeyRound className="size-3.5" />} {stored ? "Replace" : "Save"}
                </Button>
                {stored && (
                  <Button size="sm" variant="outline" onClick={() => onChange(p.id, "clear")} disabled={readOnly || busy} className="gap-1.5">
                    <Trash2 className="size-3.5" /> Remove
                  </Button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Info({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-xs uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("mt-0.5 truncate", mono && "font-mono text-xs")}>{value}</div>
    </div>
  );
}
