import { brandThemeCss, type ThemeMode } from "@/lib/theme/brand-theme";
import { ThemeBoot } from "./theme-boot";

/**
 * Themes everything below the root layout with the business's colours and sets light or dark
 * before first paint. The stylesheet is generated from validated numbers only (see `brandThemeCss`).
 */
export function BrandTheme({ colors, mode }: { colors: readonly string[]; mode: ThemeMode }) {
  const css = brandThemeCss(colors);
  return (
    <>
      {css && <style dangerouslySetInnerHTML={{ __html: css }} />}
      <ThemeBoot mode={mode} />
    </>
  );
}
