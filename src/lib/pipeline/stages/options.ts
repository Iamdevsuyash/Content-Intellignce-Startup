import type { AIRequestOverrides } from "@/lib/ai/config";

/** Options shared by LLM-backed stages. */
export interface StageOptions {
  overrides?: AIRequestOverrides;
  /** Why the previous attempt was rejected (from quality check); asked to be fixed this time. */
  feedback?: string;
}
