"use client";

import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { createT, type Locale, type TFunction } from "./index";

interface I18n {
  locale: Locale;
  t: TFunction;
}

const I18nContext = createContext<I18n>({ locale: "en", t: createT("en") });

/** Gives client components `useT()`. The catalogs are small, so the page ships them whole. */
export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo(() => ({ locale, t: createT(locale) }), [locale]);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useT(): TFunction {
  return useContext(I18nContext).t;
}

export function useLocale(): Locale {
  return useContext(I18nContext).locale;
}
