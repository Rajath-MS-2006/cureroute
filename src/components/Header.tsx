"use client";

import { useEffect, useState } from "react";
import { Activity, History, Menu, Phone, RotateCcw, X } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import LanguageSelect from "@/components/LanguageSelect";
import ThemeSelect, { ThemeSegmented } from "@/components/ThemeSelect";
import { Button, cx } from "@/components/ui";

interface HeaderProps {
  onNewAssessment: () => void;
  onOpenHistory: () => void;
  showNew: boolean;
  historyCount: number;
}

export function Logo({ small = false }: { small?: boolean }) {
  const { t } = useLanguage();
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <div className="w-9 h-9 rounded-xl bg-primary text-primary-fg flex items-center justify-center shrink-0 shadow-sm">
        <Activity className="w-5 h-5" strokeWidth={2.5} aria-hidden />
      </div>
      <div className={cx("min-w-0 leading-tight", small && "sr-only")}>
        <p className="text-[17px] font-bold tracking-tight text-fg">CureRoute</p>
        {!small && <p className="text-[11px] text-subtle font-medium truncate">{t.tagline}</p>}
      </div>
    </div>
  );
}

export default function Header({ onNewAssessment, onOpenHistory, showNew, historyCount }: HeaderProps) {
  const { t } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setMenuOpen(false);
    const onResize = () => window.innerWidth >= 768 && setMenuOpen(false);
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md supports-[backdrop-filter]:bg-bg/75 no-print">
      <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-2 h-16">
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-3 focus:top-3 focus:z-50 focus:rounded-lg focus:bg-surface focus:px-3 focus:py-2 focus:text-fg">
            {t.skipToContent}
          </a>
          <div className="hidden min-[380px]:block">
            <Logo />
          </div>
          <div className="min-[380px]:hidden">
            <Logo small />
          </div>

          {/* Desktop / tablet */}
          <nav className="hidden md:flex items-center gap-2" aria-label="Main">
            {showNew && (
              <Button variant="ghost" size="sm" onClick={onNewAssessment} aria-label={t.newAssessment} title={t.newAssessment}>
                <RotateCcw className="w-4 h-4" aria-hidden />
                <span className="hidden lg:inline whitespace-nowrap">{t.newAssessment}</span>
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={onOpenHistory} aria-label={t.history} title={t.history}>
              <History className="w-4 h-4" aria-hidden />
              <span className="hidden lg:inline whitespace-nowrap">{t.history}</span>
              {historyCount > 0 && (
                <span className="ml-0.5 rounded-full bg-surface-3 px-1.5 text-[11px] font-semibold text-muted tabular-nums">{historyCount}</span>
              )}
            </Button>
            <div className="w-px h-6 bg-line mx-1" aria-hidden />
            <LanguageSelect />
            <ThemeSelect />
            <a
              href="tel:112"
              aria-label={t.call112}
              className="inline-flex items-center gap-1.5 h-10 px-3.5 rounded-xl bg-danger-solid text-white text-sm font-semibold whitespace-nowrap hover:brightness-110 transition"
            >
              <Phone className="w-4 h-4" aria-hidden />
              <span className="lg:hidden">112</span>
              <span className="hidden lg:inline">{t.call112}</span>
            </a>
          </nav>

          {/* Mobile */}
          <div className="flex md:hidden items-center gap-1.5 min-w-0">
            <a
              href="tel:112"
              aria-label={t.call112}
              className="inline-flex items-center gap-1 h-10 px-2.5 rounded-xl bg-danger-solid text-white text-sm font-bold"
            >
              <Phone className="w-4 h-4" aria-hidden />
              112
            </a>
            <LanguageSelect compact />
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-expanded={menuOpen}
              aria-controls="mobile-menu"
              aria-label={menuOpen ? t.closeMenu : t.menu}
              className="inline-flex items-center justify-center h-10 w-10 rounded-xl border border-line bg-surface text-fg cursor-pointer"
            >
              {menuOpen ? <X className="w-5 h-5" aria-hidden /> : <Menu className="w-5 h-5" aria-hidden />}
            </button>
          </div>
        </div>
      </div>

      {menuOpen && (
        <div id="mobile-menu" className="md:hidden border-t border-line bg-surface animate-fade-in">
          <div className="px-3 py-3 space-y-2">
            {showNew && (
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  onNewAssessment();
                }}
                className="w-full flex items-center gap-3 min-h-12 px-3 rounded-xl text-fg hover:bg-surface-2 cursor-pointer"
              >
                <RotateCcw className="w-5 h-5 text-muted" aria-hidden />
                {t.newAssessment}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onOpenHistory();
              }}
              className="w-full flex items-center gap-3 min-h-12 px-3 rounded-xl text-fg hover:bg-surface-2 cursor-pointer"
            >
              <History className="w-5 h-5 text-muted" aria-hidden />
              <span className="flex-1 text-left">{t.history}</span>
              {historyCount > 0 && <span className="rounded-full bg-surface-3 px-2 text-xs text-muted">{historyCount}</span>}
            </button>
            <div className={cx("pt-2 border-t border-line")}>
              <p className="px-1 pb-2 text-xs font-semibold uppercase tracking-wider text-subtle">{t.theme}</p>
              <ThemeSegmented />
            </div>
          </div>
        </div>
      )}
    </header>
  );
}
