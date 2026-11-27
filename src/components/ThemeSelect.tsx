"use client";

import { Check, Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemePreference } from "@/context/ThemeContext";
import { useLanguage } from "@/context/LanguageContext";
import { usePopover } from "@/hooks/usePopover";
import { cx } from "@/components/ui";

const ICONS = { light: Sun, dark: Moon, system: Monitor } as const;

function useOptions() {
  const { t } = useLanguage();
  return [
    { value: "light" as ThemePreference, label: t.themeLight },
    { value: "dark" as ThemePreference, label: t.themeDark },
    { value: "system" as ThemePreference, label: t.themeSystem },
  ];
}

/** Header control: icon button with a small Light / Dark / System menu. */
export default function ThemeSelect() {
  const { preference, resolved, setPreference } = useTheme();
  const { t } = useLanguage();
  const options = useOptions();
  const { open, toggle, close, rootRef, triggerRef } = usePopover<HTMLDivElement>();
  const Current = preference === "system" ? (resolved === "dark" ? Moon : Sun) : ICONS[preference];

  return (
    <div className="relative" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        onClick={toggle}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t.theme}: ${options.find((o) => o.value === preference)?.label}`}
        title={t.theme}
        className={cx(
          "inline-flex items-center justify-center h-10 w-10 rounded-xl border border-line bg-surface text-fg transition-colors cursor-pointer",
          "hover:border-line-strong hover:bg-surface-2",
          open && "border-primary/60 ring-2 ring-primary/20"
        )}
      >
        <Current className="w-[18px] h-[18px]" aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={t.theme}
          className="absolute right-0 top-full mt-2 z-50 w-44 rounded-2xl border border-line bg-surface shadow-pop p-1.5 animate-pop-in origin-top-right"
        >
          {options.map(({ value, label }) => {
            const Icon = ICONS[value];
            const active = preference === value;
            return (
              <button
                key={value}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  setPreference(value);
                  close(true);
                }}
                className={cx(
                  "w-full flex items-center gap-2.5 rounded-xl px-3 min-h-10 text-sm transition-colors cursor-pointer",
                  active ? "bg-primary/10 text-fg font-medium" : "text-fg hover:bg-surface-2"
                )}
              >
                <Icon className="w-4 h-4 text-muted" aria-hidden />
                <span className="flex-1 text-left">{label}</span>
                <Check className={cx("w-4 h-4 text-primary", active ? "opacity-100" : "opacity-0")} aria-hidden />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Inline segmented version for the mobile menu. */
export function ThemeSegmented() {
  const { preference, setPreference } = useTheme();
  const { t } = useLanguage();
  const options = useOptions();
  return (
    <div role="radiogroup" aria-label={t.theme} className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-surface-2 border border-line">
      {options.map(({ value, label }) => {
        const Icon = ICONS[value];
        const active = preference === value;
        return (
          <button
            key={value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => setPreference(value)}
            className={cx(
              "flex items-center justify-center gap-1.5 min-h-10 rounded-lg text-sm transition-colors cursor-pointer",
              active ? "bg-surface text-fg font-medium shadow-card" : "text-muted hover:text-fg"
            )}
          >
            <Icon className="w-4 h-4" aria-hidden />
            {label}
          </button>
        );
      })}
    </div>
  );
}
