"use client";

import { CheckCircle2, KeyRound, Loader2, PlugZap, ShieldCheck, XCircle } from "lucide-react";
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
  source: "request" | "env" | "default";
  hasKey: boolean;
  keyCount: number;
  keyHint: string | null;
  mockFallback: boolean;
  envProviders: string[];
}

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
  gemini: "gemini-flash-latest",
  mock: "sitare-mock-v1",
};

export function AIProviderSettings() {
  const [settings, setSettings] = useState<BrowserAISettings>(DEFAULT_BROWSER_AI_SETTINGS);
  const [saved, setSaved] = useState<BrowserAISettings>(DEFAULT_BROWSER_AI_SETTINGS);
  const [config, setConfig] = useState<ServerConfig | null>(null);
  const [testing, setTesting] = useState(false);
  const [test, setTest] = useState<TestResult | null>(null);

  const refreshConfig = useCallback(async () => {
    try {
      const res = await fetch("/api/ai/config", { headers: aiHeaders() });
      const json = (await res.json()) as { data: ServerConfig };
      setConfig(json.data);
    } catch {
      setConfig(null);
    }
  }, []);

  useEffect(() => {
    // Defer to a callback so the localStorage read happens after hydration.
    const t = setTimeout(() => {
      const s = loadAISettings();
      setSettings(s);
      setSaved(s);
      void refreshConfig();
    }, 0);
    return () => clearTimeout(t);
  }, [refreshConfig]);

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
      <SectionCard title="AI provider" description="Sitare is provider-agnostic. Plug in Claude, Gemini or OpenAI — swap models or rotate keys any time without redeploying.">
        <div className="space-y-5">
          <div className="rounded-lg border border-border bg-surface p-4">
            <div className="mb-2 flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <PlugZap className="size-3.5" /> Active configuration
            </div>
            {config ? (
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <Info label="Provider" value={providerLabel(config.provider)} />
                <Info label="Model" value={config.model} mono />
                <Info label="Resolved from" value={config.source === "request" ? "Browser settings" : config.source === "env" ? "Server environment" : "Default (offline mock)"} />
                <Info label="API key" value={config.hasKey ? `${config.keyHint ?? "configured"}${config.keyCount > 1 ? ` · ${config.keyCount} keys in rotation` : ""}` : "None — offline mock output"} mono={config.hasKey} />
                <div className="sm:col-span-2 text-xs text-muted-foreground">
                  Server env keys: {config.envProviders.length ? config.envProviders.map(providerLabel).join(", ") : "none"} · Mock fallback {config.mockFallback ? "on" : "off"}
                </div>
              </div>
            ) : (
              <div className="text-xs text-muted-foreground">Loading…</div>
            )}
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
            <div className={cn("flex items-start gap-2 rounded-md border px-3 py-2.5 text-xs", test.okay ? "border-success/40 bg-success/10 text-success" : "border-destructive/40 bg-destructive/10 text-destructive")}>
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
            Keys entered here are stored only in this browser and sent as request headers to your own Sitare server for each AI call. They are never persisted server-side. For deployments, set them as environment variables instead (see .env.example).
          </p>
        </div>
      </SectionCard>
    </div>
  );
}

function Info({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div>
      <div className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={cn("mt-0.5 truncate", mono && "font-mono text-xs")}>{value}</div>
    </div>
  );
}
