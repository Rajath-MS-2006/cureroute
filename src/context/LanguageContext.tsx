"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, ReactNode } from "react";
import { en, type UIStrings } from "@/i18n/en";
import { hi } from "@/i18n/hi";
import { kn } from "@/i18n/kn";
import { ta } from "@/i18n/ta";
import { te } from "@/i18n/te";
import { more, moreEn } from "@/i18n/more";

/** Supported languages. `label` is the English name, `nativeLabel` the name in its own script. */
export const LANGUAGE_MAP = {
  en: { label: "English", nativeLabel: "English", locale: "en-IN" },
  hi: { label: "Hindi", nativeLabel: "हिन्दी", locale: "hi-IN" },
  kn: { label: "Kannada", nativeLabel: "ಕನ್ನಡ", locale: "kn-IN" },
  ta: { label: "Tamil", nativeLabel: "தமிழ்", locale: "ta-IN" },
  te: { label: "Telugu", nativeLabel: "తెలుగు", locale: "te-IN" },
} as const;

export type LanguageCode = keyof typeof LANGUAGE_MAP;
export const LANGUAGE_CODES = Object.keys(LANGUAGE_MAP) as LanguageCode[];

const TABLES: Record<LanguageCode, Partial<UIStrings>> = { en, hi, kn, ta, te };
const STORAGE_KEY = "cureroute.lang";

/** Missing keys fall back to English, so a gap in a translation never shows a blank. */
const RESOLVED: Record<LanguageCode, UIStrings> = Object.fromEntries(
  LANGUAGE_CODES.map((code) => [code, { ...en, ...moreEn, ...TABLES[code], ...(code === "en" ? {} : more[code]) } as UIStrings])
) as Record<LanguageCode, UIStrings>;

/** Fill {placeholders}. */
export function fmt(template: string, vars: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
}

function isLanguage(v: unknown): v is LanguageCode {
  return typeof v === "string" && v in LANGUAGE_MAP;
}

function readStored(): LanguageCode {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    if (isLanguage(v)) return v;
  } catch {
    /* storage unavailable */
  }
  return "en";
}

interface LanguageContextType {
  currentLanguage: LanguageCode;
  setCurrentLanguage: (lang: LanguageCode) => void;
  getLocale: () => string;
  t: UIStrings;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [currentLanguage, setLang] = useState<LanguageCode>(readStored);

  useEffect(() => {
    document.documentElement.lang = currentLanguage;
  }, [currentLanguage]);

  const setCurrentLanguage = useCallback((lang: LanguageCode) => {
    setLang(lang);
    try {
      localStorage.setItem(STORAGE_KEY, lang);
    } catch {
      /* storage unavailable */
    }
  }, []);

  const value = useMemo<LanguageContextType>(
    () => ({
      currentLanguage,
      setCurrentLanguage,
      getLocale: () => LANGUAGE_MAP[currentLanguage].locale,
      t: RESOLVED[currentLanguage],
    }),
    [currentLanguage, setCurrentLanguage]
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (!context) throw new Error("useLanguage must be used within a LanguageProvider");
  return context;
}
