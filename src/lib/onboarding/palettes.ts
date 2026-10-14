/** Starting colour sets for owners without brand colours. Primary first; each reads well with white or dark text. */
export interface BrandPalette {
  id: string;
  name: { en: string; hi: string };
  colors: string[];
}

export const BRAND_PALETTES: BrandPalette[] = [
  { id: "teal", name: { en: "Calm teal", hi: "शांत हरा-नीला" }, colors: ["#0f766e", "#f0fdfa", "#f59e0b"] },
  { id: "blue", name: { en: "Trusted blue", hi: "भरोसे का नीला" }, colors: ["#1d4ed8", "#eff6ff", "#f59e0b"] },
  { id: "green", name: { en: "Fresh green", hi: "ताज़ा हरा" }, colors: ["#15803d", "#f0fdf4", "#ea580c"] },
  { id: "maroon", name: { en: "Warm maroon", hi: "गहरा मैरून" }, colors: ["#9f1239", "#fff1f2", "#ca8a04"] },
  { id: "purple", name: { en: "Soft purple", hi: "हल्का बैंगनी" }, colors: ["#6d28d9", "#f5f3ff", "#0d9488"] },
  { id: "slate", name: { en: "Clean slate", hi: "साफ़ स्लेटी" }, colors: ["#334155", "#f8fafc", "#0ea5e9"] },
];
