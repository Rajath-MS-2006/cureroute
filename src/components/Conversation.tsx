"use client";

import { useEffect, useRef } from "react";
import { Activity, Check, Loader2, Mic, RotateCcw, Volume2, VolumeX } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import type { TriageController } from "@/hooks/useTriage";
import type { Slot } from "@/lib/nlp";
import { Button, TypingDots, cx } from "@/components/ui";
import { speakable, useSpeaker } from "@/lib/speaker";
import SpeedControl from "@/components/SpeedControl";

const ORDER: Slot[] = ["symptoms", "duration", "severity"];

/** Symptoms → Duration → Severity → Guidance, driven by the slots the backend reports. */
export function ProgressSteps({ triage }: { triage: TriageController }) {
  const { t } = useLanguage();
  const { slots, awaiting, phase } = triage;
  const labels: Record<Slot | "result", string> = {
    symptoms: t.stepSymptoms,
    duration: t.stepDuration,
    severity: t.stepSeverity,
    result: t.stepResult,
  };
  const steps = [...ORDER, "result" as const].map((key) => {
    const done = key === "result" ? phase === "done" : phase === "done" || !!slots[key];
    const current = key === "result" ? false : awaiting === key;
    return { key, done, current };
  });
  return (
    <nav aria-label={t.progressLabel}>
      <ol className="flex items-center gap-1 sm:gap-2">
        {steps.map((s, i) => (
          <li key={s.key} className="flex items-center gap-1 sm:gap-2 min-w-0 flex-1 last:flex-none">
            <span
              className={cx(
                "flex items-center gap-1.5 min-w-0 text-xs font-medium",
                s.done ? "text-fg" : s.current ? "text-primary" : "text-subtle"
              )}
              aria-current={s.current ? "step" : undefined}
            >
              <span
                className={cx(
                  "w-6 h-6 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 border",
                  s.done && "bg-primary border-primary text-primary-fg",
                  s.current && "border-primary text-primary bg-primary/10",
                  !s.done && !s.current && "border-line text-subtle"
                )}
              >
                {s.done ? <Check className="w-3.5 h-3.5" strokeWidth={3} aria-hidden /> : i + 1}
              </span>
              <span className={cx("truncate", !s.current && "hidden sm:inline")}>{labels[s.key]}</span>
            </span>
            {i < steps.length - 1 && <span className={cx("h-px flex-1 min-w-2", s.done ? "bg-primary/50" : "bg-line")} aria-hidden />}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export default function Conversation({ triage }: { triage: TriageController }) {
  const { t, currentLanguage } = useLanguage();
  const { messages, busy, awaiting, phase, send, restart, capabilities } = triage;
  const endRef = useRef<HTMLDivElement>(null);
  const sending = busy === "sending";
  const speaker = useSpeaker();
  const serverSpeech = !!capabilities?.speech;
  const questionText = (m: (typeof messages)[number]) => (m.slot ? t[`ask_${m.slot}`] : m.text);
  const readQuestion = (m: (typeof messages)[number]) =>
    void speaker.speak(`q-${m.id}`, [{ lang: currentLanguage, text: speakable(questionText(m)) }], serverSpeech);

  // If the person answered by voice, read the next question aloud in their language.
  const lastSpokenRef = useRef<string | null>(null);
  useEffect(() => {
    const last = messages[messages.length - 1];
    const prev = messages[messages.length - 2];
    if (last?.role === "assistant" && prev?.via === "voice" && lastSpokenRef.current !== last.id) {
      lastSpokenRef.current = last.id;
      void speaker.speak(`q-${last.id}`, [{ lang: currentLanguage, text: speakable(last.slot ? t[`ask_${last.slot}`] : last.text) }], serverSpeech);
    }
  }, [messages, currentLanguage, serverSpeech, speaker, t]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [messages.length, sending]);

  const durationChoices: [string, string][] = [
    [t.quickToday, "since this morning"],
    [t.quick2days, "for 2-3 days"],
    [t.quickWeek, "for 1 week"],
    [t.quick2weeks, "more than 2 weeks"],
  ];

  const last = messages[messages.length - 1];
  const showQuick = !sending && phase === "collecting" && last?.role === "assistant";

  return (
    <section aria-label={t.resultTitle} className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex-1 min-w-0">
          <ProgressSteps triage={triage} />
        </div>
        <Button size="sm" variant="ghost" onClick={restart} className="shrink-0">
          <RotateCcw className="w-4 h-4" aria-hidden />
          <span className="hidden sm:inline">{t.startOver}</span>
          <span className="sr-only sm:hidden">{t.startOver}</span>
        </Button>
      </div>

      <ol className="space-y-3" aria-live="polite" aria-relevant="additions">
        {messages.map((m) =>
          m.role === "user" ? (
            <li key={m.id} className="flex justify-end animate-fade-in">
              <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-br-md bg-primary/12 border border-primary/20 px-4 py-2.5 text-[15px] text-fg whitespace-pre-wrap break-words">
                <span className="sr-only">{t.you}: </span>
                {m.via === "voice" && <Mic className="inline w-3.5 h-3.5 mr-1.5 -mt-0.5 text-primary" aria-hidden />}
                {m.text}
              </div>
            </li>
          ) : (
            <li key={m.id} className="flex items-start gap-2.5 animate-fade-in">
              <span className="w-8 h-8 rounded-full bg-primary text-primary-fg flex items-center justify-center shrink-0" aria-hidden>
                <Activity className="w-4 h-4" strokeWidth={2.5} />
              </span>
              <div className="max-w-[85%] sm:max-w-[75%] rounded-2xl rounded-tl-md bg-surface border border-line px-4 py-2.5 text-[15px] text-fg shadow-card">
                <span className="sr-only">{t.assistant}: </span>
                {questionText(m)}
              </div>
              <button
                type="button"
                onClick={() => (speaker.playingId === `q-${m.id}` ? speaker.stop() : readQuestion(m))}
                aria-label={speaker.playingId === `q-${m.id}` ? t.stopReading : t.readQuestion}
                title={speaker.playingId === `q-${m.id}` ? t.stopReading : t.readQuestion}
                className="mt-1 h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-full text-muted hover:text-primary hover:bg-primary/10 cursor-pointer"
              >
                {speaker.loadingId === `q-${m.id}` ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden />
                ) : speaker.playingId === `q-${m.id}` ? (
                  <VolumeX className="w-4 h-4" aria-hidden />
                ) : (
                  <Volume2 className="w-4 h-4" aria-hidden />
                )}
              </button>
            </li>
          )
        )}
        {sending && (
          <li className="flex items-center gap-2.5 text-muted">
            <span className="w-8 h-8 rounded-full bg-surface-2 border border-line flex items-center justify-center shrink-0" aria-hidden>
              <Activity className="w-4 h-4 text-primary" />
            </span>
            <span className="rounded-2xl bg-surface border border-line px-4 py-3">
              <TypingDots label={t.thinking} />
            </span>
          </li>
        )}
      </ol>

      {showQuick && awaiting === "duration" && (
        <div className="flex flex-wrap gap-2 pl-10 animate-fade-in">
          {durationChoices.map(([label, value]) => (
            <Button key={value} size="sm" variant="secondary" className="rounded-full" onClick={() => send(value, "quick", label)}>
              {label}
            </Button>
          ))}
        </div>
      )}

      {showQuick && awaiting === "severity" && (
        <div className="pl-10 animate-fade-in">
          <div className="grid grid-cols-5 sm:grid-cols-10 gap-1.5 max-w-md" role="group" aria-label={t.ask_severity}>
            {Array.from({ length: 10 }, (_, i) => i + 1).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => send(`${n}/10`, "quick", `${n}/10`)}
                className={cx(
                  "h-10 rounded-lg border text-sm font-semibold tabular-nums transition-colors cursor-pointer",
                  n <= 3 && "border-success/40 text-success hover:bg-success/10",
                  n > 3 && n <= 7 && "border-warning/40 text-warning hover:bg-warning/10",
                  n > 7 && "border-danger/40 text-danger hover:bg-danger/10"
                )}
              >
                {n}
              </button>
            ))}
          </div>
          <div className="mt-1.5 flex justify-between max-w-md text-[11px] text-subtle">
            <span>{t.sevMild}</span>
            <span className="hidden sm:inline">{t.sevScaleHint}</span>
            <span>{t.sevSevere}</span>
          </div>
        </div>
      )}

      {showQuick && <p className="pl-10 text-xs text-subtle">{t.followupHint}</p>}
      {speaker.playingId?.startsWith("q-") && (
        <div className="pl-10 animate-fade-in">
          <SpeedControl />
        </div>
      )}
      <div ref={endRef} />
    </section>
  );
}
