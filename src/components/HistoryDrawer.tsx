"use client";

import { useEffect, useRef, useState } from "react";
import { History, Lock, Trash2, X } from "lucide-react";
import { LANGUAGE_MAP, useLanguage, type LanguageCode } from "@/context/LanguageContext";
import { clearHistory, historyEnabled, removeHistory, setHistoryEnabled, type HistoryEntry } from "@/lib/history";
import { cleanSlot } from "@/lib/assessment";
import { finalUrgency } from "@/lib/risk";
import { urgencyLabel } from "@/components/ResultsPanel";
import { Button, cx } from "@/components/ui";

const DOT = { emergency: "bg-danger", urgent: "bg-warning", routine: "bg-accent", selfcare: "bg-success" } as const;

interface Props {
  open: boolean;
  onClose: () => void;
  entries: HistoryEntry[];
  onChange: (entries: HistoryEntry[]) => void;
  onOpenEntry: (e: HistoryEntry) => void;
}

export default function HistoryDrawer({ open, onClose, entries, onChange, onOpenEntry }: Props) {
  const { t, getLocale } = useLanguage();
  const [enabled, setEnabled] = useState(historyEnabled);
  const [confirmClear, setConfirmClear] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const prev = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      // Keep Tab focus inside the dialog
      if (e.key === "Tab" && panelRef.current) {
        const f = panelRef.current.querySelectorAll<HTMLElement>("button, [href], input, [tabindex]:not([tabindex='-1'])");
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = overflow;
      prev?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  const toggle = () => {
    const next = !enabled;
    setHistoryEnabled(next);
    setEnabled(next);
    if (!next) onChange([]);
  };

  return (
    <div className="fixed inset-0 z-50 no-print">
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px] animate-fade-in" onClick={onClose} aria-hidden />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="history-title"
        tabIndex={-1}
        className="absolute right-0 top-0 bottom-0 w-full sm:w-[26rem] bg-surface border-l border-line shadow-pop flex flex-col animate-slide-in-right outline-none"
      >
        <div className="flex items-center justify-between gap-3 px-4 sm:px-5 h-16 border-b border-line shrink-0">
          <h2 id="history-title" className="flex items-center gap-2 text-base font-semibold text-fg">
            <History className="w-5 h-5 text-primary" aria-hidden />
            {t.historyTitle}
          </h2>
          <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label={t.close}>
            <X className="w-5 h-5" aria-hidden />
          </Button>
        </div>

        <div className="px-4 sm:px-5 py-4 border-b border-line shrink-0">
          <label className="flex items-start gap-3 cursor-pointer">
            <span className="flex-1">
              <span className="block text-sm font-medium text-fg">{t.historyToggle}</span>
              <span className="mt-0.5 flex items-start gap-1.5 text-xs text-muted">
                <Lock className="w-3.5 h-3.5 mt-px shrink-0" aria-hidden />
                {t.historyToggleHelp}
              </span>
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label={t.historyToggle}
              onClick={toggle}
              className={cx(
                "relative mt-0.5 inline-flex h-7 w-12 shrink-0 rounded-full border transition-colors cursor-pointer",
                enabled ? "bg-primary border-primary" : "bg-surface-3 border-line-strong"
              )}
            >
              <span className="sr-only">{t.historyToggle}</span>
              <span
                className={cx(
                  "absolute top-0.5 h-5.5 w-5.5 rounded-full bg-white shadow transition-transform",
                  enabled ? "translate-x-[1.375rem]" : "translate-x-0.5"
                )}
                aria-hidden
              />
            </button>
          </label>
        </div>

        <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4">
          {!enabled && entries.length === 0 ? (
            <p className="text-sm text-muted">{t.historyOffText}</p>
          ) : entries.length === 0 ? (
            <p className="text-sm text-muted">{t.historyEmpty}</p>
          ) : (
            <ul className="space-y-2">
              {entries.map((e) => {
                const u = finalUrgency(e.result);
                const symptoms = cleanSlot(e.result.slots.symptoms) ?? e.inputs[0] ?? "—";
                const lang = LANGUAGE_MAP[(e.language as LanguageCode) in LANGUAGE_MAP ? (e.language as LanguageCode) : "en"];
                return (
                  <li key={e.id} className="group flex items-stretch gap-1 rounded-xl border border-line bg-surface hover:border-line-strong">
                    <button
                      type="button"
                      onClick={() => onOpenEntry(e)}
                      className="flex-1 min-w-0 text-left px-3 py-2.5 cursor-pointer rounded-l-xl hover:bg-surface-2"
                    >
                      <span className="flex items-center gap-2 text-xs text-muted">
                        <span className={cx("w-2 h-2 rounded-full", DOT[u])} aria-hidden />
                        {urgencyLabel(t, u)}
                      </span>
                      <span className="mt-1 block text-sm font-medium text-fg truncate" lang="en">
                        {symptoms}
                      </span>
                      <span className="mt-0.5 block text-xs text-subtle">
                        {new Date(e.createdAt).toLocaleString(getLocale(), { dateStyle: "medium", timeStyle: "short" })} · {lang.nativeLabel}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onChange(removeHistory(e.id))}
                      aria-label={`${t.delete}: ${symptoms}`}
                      className="px-3 text-subtle hover:text-danger hover:bg-danger/10 rounded-r-xl cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {entries.length > 0 && (
          <div className="px-4 sm:px-5 py-3 border-t border-line shrink-0">
            {confirmClear ? (
              <div className="space-y-2">
                <p className="text-sm text-fg">{t.historyClearConfirm}</p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => {
                      clearHistory();
                      onChange([]);
                      setConfirmClear(false);
                    }}
                  >
                    {t.confirmDelete}
                  </Button>
                  <Button size="sm" variant="secondary" onClick={() => setConfirmClear(false)}>
                    {t.cancel}
                  </Button>
                </div>
              </div>
            ) : (
              <Button size="sm" variant="ghost" className="text-danger hover:text-danger" onClick={() => setConfirmClear(true)}>
                <Trash2 className="w-4 h-4" aria-hidden />
                {t.historyClear}
              </Button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
