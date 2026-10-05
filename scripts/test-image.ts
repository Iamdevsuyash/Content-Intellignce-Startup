/**
 * Manual check of the configured image provider (reads .env).
 *   npm run image:test -- "optional prompt"
 * Writes the result to .data/test-image.<ext>.
 */
import "dotenv/config";
import { mkdirSync, writeFileSync } from "node:fs";
import { generateImage } from "../src/lib/ai/image/generate";

async function main() {
  const prompt = process.argv[2] ?? "warm sunlit bakery counter with fresh croissants, soft morning light, no text";
  const img = await generateImage({ task: "manual-test", prompt, width: 1080, height: 1350 });
  mkdirSync(".data", { recursive: true });
  const file = `.data/test-image.${img.mimeType.split("/")[1]}`;
  writeFileSync(file, img.bytes);
  console.log({ file, provider: img.provider, model: img.model, mock: img.mock, size: `${img.width}x${img.height}`, latencyMs: img.latencyMs, costUsd: img.costUsd, fallbackReason: img.fallbackReason });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
