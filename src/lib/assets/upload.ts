import { z } from "zod";
import { ASSET_TYPES, type AssetType } from "@/lib/types";
import { readImageInfo, type ImageInfo, type ImageMimeType } from "./image-info";

/** Stays under the 10 MB request-body limit Next.js applies when middleware runs. */
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MIN_IMAGE_SIDE = 32;
export const MAX_IMAGE_SIDE = 8000;
export const MAX_IMAGE_PIXELS = 40_000_000;
export const ACCEPTED_IMAGE_TYPES: ImageMimeType[] = ["image/png", "image/jpeg", "image/webp"];
export const FILE_EXTENSIONS: Record<ImageMimeType, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/** Types a user can pick; `generated` is reserved for pipeline output. */
export const UPLOADABLE_ASSET_TYPES = ASSET_TYPES.filter((t) => t !== "generated" && t !== "video") as Exclude<
  AssetType,
  "generated" | "video"
>[];

export class UploadError extends Error {}

/** Validates an uploaded file's size, real format and dimensions. Throws UploadError with a user-facing message. */
export function validateImageUpload(bytes: Uint8Array): ImageInfo {
  if (bytes.length === 0) throw new UploadError("The file is empty.");
  if (bytes.length > MAX_UPLOAD_BYTES) throw new UploadError(`Files must be ${MAX_UPLOAD_BYTES / 1024 / 1024} MB or smaller.`);
  const info = readImageInfo(bytes);
  if (!info) throw new UploadError("Only PNG, JPEG and WebP images are supported.");
  const { width, height } = info;
  if (width < MIN_IMAGE_SIDE || height < MIN_IMAGE_SIDE) {
    throw new UploadError(`Images must be at least ${MIN_IMAGE_SIDE}×${MIN_IMAGE_SIDE} px.`);
  }
  if (width > MAX_IMAGE_SIDE || height > MAX_IMAGE_SIDE || width * height > MAX_IMAGE_PIXELS) {
    throw new UploadError(`Images must be at most ${MAX_IMAGE_SIDE} px per side and ${MAX_IMAGE_PIXELS / 1_000_000} MP.`);
  }
  return info;
}

const assetTypeField = z.enum(UPLOADABLE_ASSET_TYPES as [AssetType, ...AssetType[]]);
const descriptionField = z.string().trim().max(500);
const tagListField = z
  .array(z.string())
  .transform((tags) => [...new Set(tags.map((t) => t.trim().toLowerCase()).filter(Boolean))])
  .pipe(z.array(z.string().max(40, "Tags must be 40 characters or fewer")).max(20, "At most 20 tags"));

/** Upload form fields; `tags` is a comma- or newline-separated string. */
export const assetMetadataSchema = z.object({
  type: assetTypeField,
  description: descriptionField.default(""),
  tags: z
    .string()
    .default("")
    .transform((v) => v.split(/[\n,]/))
    .pipe(tagListField),
});

/** PATCH body (JSON). No defaults, so omitted fields stay unchanged. */
export const assetUpdateSchema = z
  .object({ type: assetTypeField, description: descriptionField, tags: tagListField })
  .partial()
  .refine((v) => Object.keys(v).length > 0, "Nothing to update");

export type AssetMetadata = z.infer<typeof assetMetadataSchema>;
