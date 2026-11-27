"use client";

import { useEffect, useRef } from "react";
import { Check, ChevronDown, Globe } from "lucide-react";
import { LANGUAGE_CODES, LANGUAGE_MAP, useLanguage, type LanguageCode } from "@/context/LanguageContext";
import { usePopover } from "@/hooks/usePopover";
import { cx } from "@/components/ui";

/** Accessible language listbox: native script first, English name alongside, check on the active one. */
export default function LanguageSelect({ compact = false }: { compact?: boolean }) {
  const { currentLanguage, setCurrentLanguage, t } = useLanguage();
  const { open, setOpen, toggle, close, rootRef, triggerRef } = usePopover<HTMLDivElement>();
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = LANGUAGE_MAP[currentLanguage];

  useEffect(() => {
    if (open) optionRefs.current[LANGUAGE_CODES.indexOf(currentLanguage)]?.focus();
  }, [open, currentLanguage]);

  const choose = (code: LanguageCode) => {
    setCurrentLanguage(code);
    close(true);
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const i = optionRefs.current.findIndex((el) => el === document.activeElement);
    const n = LANGUAGE_CODES.length;
    const go = (j: number) => {
      e.preventDefault();
      optionRefs.current[(j + n) % n]?.focus();
    };
    if (e.key === "ArrowDown") go(i + 1);
    else if (e.key === "ArrowUp") go(i - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(n - 1);
    else if (e.key === "Tab") setOpen(false);
  };

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${t.selectLanguage}: ${current.nativeLabel}${currentLanguage !== "en" ? ` (${current.label})` : ""}`}
        className={cx(
          "inline-flex items-center gap-1.5 h-10 rounded-xl border text-sm font-medium transition-colors cursor-pointer",
          "border-line bg-surface text-fg hover:border-line-strong hover:bg-surface-2",
          open && "border-primary/60 ring-2 ring-primary/20",
          compact ? "px-2.5" : "px-3"
        )}
      >
        <Globe className="w-4 h-4 text-primary shrink-0" aria-hidden />
        <span className={cx("truncate", compact ? "max-w-[4.5rem]" : "max-w-[7rem]")}>{current.nativeLabel}</span>
        <ChevronDown className={cx("w-3.5 h-3.5 text-subtle transition-transform", open && "rotate-180")} aria-hidden />
      </button>

      {open && (
        <div
          role="listbox"
          aria-label={t.selectLanguage}
          onKeyDown={onKeyDown}
          className="absolute right-0 top-full mt-2 z-50 w-60 max-w-[calc(100vw-1.5rem)] rounded-2xl border border-line bg-surface shadow-pop p-1.5 animate-pop-in origin-top-right"
        >
          <p className="px-3 pt-1.5 pb-2 text-[11px] font-semibold uppercase tracking-wider text-subtle">{t.selectLanguage}</p>
          {LANGUAGE_CODES.map((code, i) => {
            const lang = LANGUAGE_MAP[code];
            const selected = code === currentLanguage;
            return (
              <button
                key={code}
                ref={(el) => {
                  optionRefs.current[i] = el;
                }}
                type="button"
                role="option"
                aria-selected={selected}
                lang={code}
                onClick={() => choose(code)}
                className={cx(
                  "w-full flex items-center gap-3 rounded-xl px-3 min-h-11 text-left transition-colors cursor-pointer",
                  selected ? "bg-primary/10 text-fg" : "text-fg hover:bg-surface-2"
                )}
              >
                <span className="flex-1 min-w-0">
                  <span className={cx("block text-[15px] leading-tight", selected && "font-semibold")}>{lang.nativeLabel}</span>
                  {code !== "en" && <span className="block text-xs text-subtle leading-tight mt-0.5" lang="en">{lang.label}</span>}
                </span>
                <span className="text-[10px] font-semibold uppercase text-subtle tabular-nums" aria-hidden>
                  {code}
                </span>
                <Check className={cx("w-4 h-4 text-primary", selected ? "opacity-100" : "opacity-0")} aria-hidden />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
