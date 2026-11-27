"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Sparkles } from "lucide-react";
import { ThemeProvider } from "@/context/ThemeContext";
import { LanguageProvider, fmt, useLanguage } from "@/context/LanguageContext";
import { useTriage } from "@/hooks/useTriage";
import { loadHistory, type HistoryEntry } from "@/lib/history";
import Header, { Logo } from "@/components/Header";
import Composer from "@/components/Composer";
import BodyMap from "@/components/BodyMap";
import ProfileCard from "@/components/ProfileCard";
import Conversation from "@/components/Conversation";
import ResultsPanel from "@/components/ResultsPanel";
import PharmacyMap from "@/components/PharmacyMap";
import HistoryDrawer from "@/components/HistoryDrawer";
import { Disclaimer, EmergencySigns, HowItWorks, PrivacyNote } from "@/components/InfoPanels";
import { Button, Card } from "@/components/ui";

export default function CureRouteApp() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <Shell />
      </LanguageProvider>
    </ThemeProvider>
  );
}

function Shell() {
  const { t, currentLanguage, getLocale } = useLanguage();
  const triage = useTriage(currentLanguage);
  const { phase, result, busy, notice, setNotice } = triage;

  const [showMap, setShowMap] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<HistoryEntry[]>(loadHistory);
  const [viewing, setViewing] = useState<HistoryEntry | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sync = () => setHistory(loadHistory());
    window.addEventListener("cureroute:history", sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener("cureroute:history", sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  // Bring a fresh result into view.
  useEffect(() => {
    if (phase === "done") resultRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [phase]);

  const findCare = useCallback(() => {
    setShowMap(true);
    requestAnimationFrame(() => document.getElementById("map")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, []);

  const newAssessment = useCallback(() => {
    setViewing(null);
    setShowMap(false);
    triage.restart();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [triage]);

  const checkAnother = useCallback(() => {
    setShowMap(false);
    triage.checkAnother();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [triage]);

  const hasActivity = phase !== "idle" || !!viewing;

  return (
    <div className="flex flex-col min-h-screen">
      <Header
        onNewAssessment={newAssessment}
        onOpenHistory={() => setHistoryOpen(true)}
        showNew={hasActivity}
        historyCount={history.length}
      />

      <main id="main" className="flex-1 w-full mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 py-6 sm:py-10">
        <div className="grid gap-6 lg:gap-8 lg:grid-cols-[minmax(0,1fr)_20rem] xl:grid-cols-[minmax(0,1fr)_22rem]">
          {/* Primary column */}
          <div className="min-w-0 space-y-6 max-w-3xl w-full mx-auto lg:mx-0 lg:max-w-none">
            {viewing ? (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-surface-2 px-4 py-2.5">
                  <p className="text-sm text-muted">
                    {fmt(t.viewingSaved, { date: new Date(viewing.createdAt).toLocaleString(getLocale(), { dateStyle: "medium", timeStyle: "short" }) })}
                  </p>
                  <Button size="sm" variant="secondary" onClick={() => setViewing(null)}>
                    <ArrowLeft className="w-4 h-4" aria-hidden />
                    {t.backToCurrent}
                  </Button>
                </div>
                <ResultsPanel result={viewing.result} readOnly onFindCare={findCare} serverSpeech={!!triage.capabilities?.speech} />
              </>
            ) : (
              <>
                {phase === "idle" && <Hero />}

                {phase === "idle" && <Composer triage={triage} mode="start" />}

                {phase === "idle" && (
                  <div className="grid gap-4 md:grid-cols-2 items-start">
                    <BodyMap
                      draft={triage.draft}
                      onPick={(word) => triage.setDraft((d) => (d.trim() ? `${d.trim().replace(/[,.]$/, "")}, ${word}` : word))}
                    />
                    <ProfileCard profile={triage.profile} onChange={triage.setProfile} />
                  </div>
                )}

                {phase === "idle" && <Examples onPick={(text) => triage.setDraft(text)} />}

                {phase !== "idle" && (
                  <Card className="p-4 sm:p-5">
                    <Conversation triage={triage} />
                    {phase === "collecting" && (
                      <div className="mt-4">
                        <Composer triage={triage} mode="reply" />
                      </div>
                    )}
                  </Card>
                )}

                {phase === "done" && result && (
                  <div ref={resultRef} className="scroll-mt-20">
                    <ResultsPanel
                      result={result}
                      onFindCare={findCare}
                      onCheckAnother={checkAnother}
                      rerendering={busy === "rerendering"}
                      notice={notice}
                      onDismissNotice={() => setNotice(null)}
                      serverSpeech={!!triage.capabilities?.speech}
                    />
                  </div>
                )}
              </>
            )}

            {showMap && <PharmacyMap />}
          </div>

          {/* Secondary column — sidebar on desktop, stacked below on mobile/tablet */}
          <div className="min-w-0 space-y-4 max-w-3xl w-full mx-auto lg:mx-0 lg:sticky lg:top-24 lg:self-start">
            <EmergencySigns />
            {phase === "idle" && !viewing && <HowItWorks />}
            <PrivacyNote />
          </div>
        </div>
      </main>

      <footer className="border-t border-line mt-6 no-print">
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 py-6 space-y-4">
          <Disclaimer />
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
            <Logo />
            <div className="text-xs text-subtle sm:text-right">
              <p>{t.footer}</p>
              <p className="mt-0.5">{t.footerTech}</p>
            </div>
          </div>
        </div>
      </footer>

      <HistoryDrawer
        open={historyOpen}
        onClose={() => setHistoryOpen(false)}
        entries={history}
        onChange={setHistory}
        onOpenEntry={(e) => {
          setViewing(e);
          setHistoryOpen(false);
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
      />
    </div>
  );
}

function Hero() {
  const { t } = useLanguage();
  return (
    <div className="animate-fade-in">
      <p className="inline-flex items-center gap-1.5 rounded-full border border-primary/25 bg-primary/8 px-3 py-1 text-xs font-medium text-primary">
        <Sparkles className="w-3.5 h-3.5" aria-hidden />
        {t.heroEyebrow}
      </p>
      <h1 className="mt-3 text-[1.75rem] leading-tight sm:text-4xl font-bold tracking-tight text-fg">{t.heroTitle}</h1>
      <p className="mt-2 text-[15px] sm:text-lg text-muted max-w-2xl leading-relaxed">{t.heroSubtitle}</p>
    </div>
  );
}

function Examples({ onPick }: { onPick: (text: string) => void }) {
  const { t } = useLanguage();
  return (
    <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wider text-subtle mb-2">{t.examplesTitle}</p>
        <div className="flex flex-wrap gap-2">
          {t.examples.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => {
                onPick(ex);
                document.getElementById("symptom-input")?.focus();
              }}
              className="text-left rounded-xl border border-line bg-surface px-3 py-2 text-sm text-fg hover:border-primary/50 hover:bg-primary/5 transition-colors cursor-pointer"
            >
              {ex}
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-2xl border border-line bg-surface-2/60 p-4">
        <p className="text-xs font-semibold uppercase tracking-wider text-subtle mb-2">{t.guideTitle}</p>
        <ul className="grid gap-1.5 text-sm text-muted">
          {t.guideItems.map((g) => (
            <li key={g} className="flex gap-2">
              <span className="mt-2 w-1.5 h-1.5 rounded-full bg-primary shrink-0" aria-hidden />
              {g}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
