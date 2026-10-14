"use client";

import { useLayoutEffect } from "react";

/**
 * Applies the light/dark class to `<html>`. The inline script does it while the page is parsed (no
 * flash of the wrong theme); the layout effect covers client-side navigation and development
 * remounts, and puts back the site's default (dark) when the workspace is left for the website.
 */
export function ThemeBoot({ mode }: { mode: "light" | "dark" }) {
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.classList.toggle("dark", mode === "dark");
    return () => root.classList.add("dark");
  }, [mode]);

  return (
    <script
      type={typeof window === "undefined" ? "text/javascript" : "text/plain"}
      suppressHydrationWarning
      dangerouslySetInnerHTML={{ __html: `document.documentElement.classList.toggle("dark",${mode === "dark"})` }}
    />
  );
}
