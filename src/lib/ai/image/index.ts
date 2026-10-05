/**
 * Sitare image generation layer — provider-agnostic, server-only.
 * Pipeline stages call `generateImage`; they never talk to an image provider directly.
 */
import "server-only";

export { generateImage, type GenerateImageOptions } from "./generate";
export { describeImageConfig } from "./config";
export type { GeneratedImage, ImageGenerationRequest, ImageProviderName } from "./types";
