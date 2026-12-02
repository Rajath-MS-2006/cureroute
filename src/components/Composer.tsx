"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Info, Loader2, Mic, Paperclip, Square, Trash2 } from "lucide-react";
import { LANGUAGE_MAP, useLanguage } from "@/context/LanguageContext";
import { ACCEPTED_FILE_TYPES, MAX_INPUT_CHARS, type TriageController } from "@/hooks/useTriage";
import { MAX_RECORDING_SECONDS, browserSpeechAvailable, useVoiceInput } from "@/hooks/useVoiceInput";
import AttachmentCard from "@/components/AttachmentCard";
import { Button, ErrorAlert, TypingDots, cx } from "@/components/ui";

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

export default function Composer({ triage, mode }: { triage: TriageController; mode: "start" | "reply" }) {
  const { t, currentLanguage } = useLanguage();
  const { draft, setDraft, send, busy, error, setError, retry, cancel, attachment, attach, removeAttachment, backend, recheck, capabilities } = triage;
  // Features the connected server can't provide are disabled with a reason, never faked.
  // Voice: the server's speech model when it has one, otherwise the browser's own recognition.
  const serverVoice = capabilities?.voice !== false;
  const [hasBrowserSpeech] = useState(browserSpeechAvailable);
  const voiceEngine = serverVoice ? "server" : "browser";
  const canVoice = serverVoice || hasBrowserSpeech;
  // Prescriptions are read on the device when the server has no vision model, so attaching always works.
  const canAttach = true;
  // Without an MT model the server may still understand common symptom words via its phrasebook.
  const understandsLanguage = capabilities?.translation !== false || !!capabilities?.phrasebook;
  const noTranslation = !understandsLanguage && currentLanguage !== "en";
  const phrasebookOnly = capabilities?.translation === false && !!capabilities?.phrasebook && currentLanguage !== "en";
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [heard, setHeard] = useState(false);
  // Without a translation model the server only understands English, so listen for English then.
  // Listen in the selected language whenever the server can understand it.
  const speechLocale = understandsLanguage ? LANGUAGE_MAP[currentLanguage].locale : "en-IN";
  const voice = useVoiceInput(
    currentLanguage,
    (text) => {
      setDraft((d) => (d.trim() ? `${d.trim()} ${text}` : text));
      setHeard(true);
      requestAnimationFrame(() => textareaRef.current?.focus());
    },
    { engine: voiceEngine, locale: speechLocale }
  );

  const sending = busy === "sending";
  const recording = voice.state === "recording";
  const transcribing = voice.state === "transcribing";
  const locked = sending || recording || transcribing;
  const overLimit = draft.length > MAX_INPUT_CHARS;

  // Auto-grow the textarea with its content.
  useLayoutEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 280)}px`;
  }, [draft, mode]);

  useEffect(() => {
    if (mode === "reply") textareaRef.current?.focus({ preventScroll: true });
  }, [mode]);

  const submit = () => {
    if (locked) return;
    setHeard(false);
    void send(undefined, heard ? "voice" : "text");
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    // Enter sends on devices with a physical keyboard; on touch keyboards Enter makes a new line.
    const coarse = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && (!coarse || e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <div className="space-y-3">
      <div
        className={cx(
          "rounded-2xl border bg-surface shadow-card transition-colors",
          "focus-within:border-primary/60 focus-within:ring-4 focus-within:ring-primary/10",
          error?.key === "emptyInput" ? "border-danger/50" : "border-line"
        )}
      >
        {attachment && (
          <div className="px-3 pt-3 sm:px-4 sm:pt-4">
            <AttachmentCard attachment={attachment} onRemove={removeAttachment} onDropFinding={triage.dropFinding} needsConfirm={triage.phase !== "idle"} />
          </div>
        )}

        <label htmlFor="symptom-input" className="sr-only">
          {t.inputLabel}
        </label>
        <textarea
          id="symptom-input"
          ref={textareaRef}
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (error) setError(null);
            if (voice.error) voice.setError(null);
          }}
          onKeyDown={onKeyDown}
          placeholder={mode === "reply" ? t.placeholderReply : t.placeholder}
          readOnly={locked}
          rows={mode === "reply" ? 1 : 3}
          aria-invalid={error?.key === "emptyInput" || overLimit || undefined}
          aria-describedby="composer-hint"
          className={cx(
            "block w-full resize-none bg-transparent px-4 pt-4 pb-2 text-base leading-relaxed text-fg placeholder:text-subtle focus:outline-none",
            mode === "reply" ? "min-h-[3.25rem]" : "min-h-[6.5rem] sm:min-h-[7.5rem]",
            locked && "opacity-70"
          )}
        />

        {recording && voice.interim && (
          <p className="mx-4 mb-2 rounded-lg bg-surface-2 px-3 py-2 text-sm text-fg italic" aria-live="polite">
            {voice.interim}
          </p>
        )}

        {heard && !locked && draft && (
          <p className="mx-4 mb-1 flex items-center gap-1.5 text-xs text-primary">
            <Info className="w-3.5 h-3.5 shrink-0" aria-hidden />
            {t.transcriptReady}
          </p>
        )}

        {/* Action bar */}
        <div className="flex items-center gap-2 px-2.5 pb-2.5 sm:px-3 sm:pb-3">
          {recording ? (
            <div className="flex flex-1 items-center gap-2 min-w-0" aria-live="polite">
              <span className="flex items-center gap-[3px] h-6 px-1" aria-hidden>
                {[0, 0.15, 0.3, 0.1, 0.25].map((d, i) => (
                  <span key={i} className="w-1 h-full rounded-full bg-danger animate-level" style={{ animationDelay: `${d}s` }} />
                ))}
              </span>
              <span className="text-sm font-medium text-danger tabular-nums">
                {t.recording} {mmss(voice.seconds)} / {mmss(MAX_RECORDING_SECONDS)}
              </span>
              <span className="flex-1" />
              <Button size="icon-sm" variant="ghost" onClick={voice.cancel} aria-label={t.cancelRecording} title={t.cancelRecording}>
                <Trash2 className="w-4 h-4" aria-hidden />
              </Button>
              <Button size="sm" variant="danger" onClick={voice.stop}>
                <Square className="w-3.5 h-3.5 fill-current" aria-hidden />
                {t.stopRecording}
              </Button>
            </div>
          ) : (
            <>
              <input
                ref={fileRef}
                type="file"
                accept={ACCEPTED_FILE_TYPES.join(",")}
                className="hidden"
                tabIndex={-1}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (f) void attach(f);
                }}
              />
              <Button
                size="icon"
                variant="ghost"
                onClick={() => fileRef.current?.click()}
                disabled={locked || attachment?.status === "reading" || !canAttach}
                aria-label={canAttach ? t.attach : t.attachUnavailable}
                title={canAttach ? t.attach : t.attachUnavailable}
              >
                <Paperclip className="w-5 h-5" aria-hidden />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                onClick={voice.start}
                disabled={locked || !canVoice}
                aria-label={canVoice ? t.voiceInput : t.voiceUnavailable}
                title={!canVoice ? t.voiceUnavailable : voiceEngine === "browser" ? `${t.voiceInput}. ${t.browserSpeechNote}` : t.voiceInput}
              >
                {transcribing ? <Loader2 className="w-5 h-5 animate-spin text-primary" aria-hidden /> : <Mic className="w-5 h-5" aria-hidden />}
              </Button>

              <div className="flex-1 min-w-0 px-1" aria-live="polite">
                {transcribing ? (
                  <span className="text-sm text-muted truncate block">{t.transcribing}</span>
                ) : sending ? (
                  <span className="flex items-center gap-2 text-sm text-muted min-w-0">
                    <TypingDots label={t.thinking} />
                    <span className="truncate">{t.thinking}</span>
                  </span>
                ) : (
                  <EngineStatus status={backend} onRetry={recheck} />
                )}
              </div>

              {draft.length > MAX_INPUT_CHARS * 0.8 && (
                <span className={cx("text-xs tabular-nums", overLimit ? "text-danger font-medium" : "text-subtle")}>
                  {draft.length}/{MAX_INPUT_CHARS}
                </span>
              )}

              {sending ? (
                <Button size="sm" variant="secondary" onClick={cancel}>
                  {t.cancel}
                </Button>
              ) : (
                <Button
                  size="icon"
                  variant="primary"
                  onClick={submit}
                  disabled={transcribing || overLimit}
                  aria-label={t.send}
                  title={t.send}
                  className={cx(!draft.trim() && "opacity-60")}
                >
                  <ArrowUp className="w-5 h-5" strokeWidth={2.5} aria-hidden />
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {voiceEngine === "browser" && hasBrowserSpeech && (recording || heard) && (
        <p className="flex items-start gap-2 text-xs text-subtle">
          <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden />
          {understandsLanguage ? t.browserSpeechNote : `${t.browserSpeechNote} ${t.speakEnglish}`}
        </p>
      )}

      {phrasebookOnly && (
        <p className="flex items-start gap-2 rounded-xl border border-info/30 bg-info/8 px-3 py-2 text-xs text-muted">
          <Info className="w-4 h-4 text-info shrink-0" aria-hidden />
          {t.litePhrasebook}
        </p>
      )}

      {noTranslation && (
        <p className="flex items-start gap-2 rounded-xl border border-info/30 bg-info/8 px-3 py-2 text-xs text-muted">
          <Info className="w-4 h-4 text-info shrink-0" aria-hidden />
          {t.liteTypeEnglish}
        </p>
      )}

      <p id="composer-hint" className="hidden sm:block text-center text-xs text-subtle">
        {t.sendHint}
      </p>

      {sending && <p className="text-center text-xs text-subtle">{t.slowNote}</p>}

      {error && (
        <ErrorAlert
          error={error}
          onRetry={retry}
          onDismiss={() => setError(null)}
          extra={error.retryable && draft ? <p className="text-xs text-muted mt-0.5">{t.errKept}</p> : null}
          tone={error.key === "emptyInput" ? "warning" : "danger"}
        />
      )}
      {voice.error && <ErrorAlert error={voice.error} onRetry={voice.start} onDismiss={() => voice.setError(null)} />}
      {voice.warning && !voice.error && <p className="text-xs text-warning">{voice.warning}</p>}
    </div>
  );
}

function EngineStatus({ status, onRetry }: { status: "checking" | "online" | "offline"; onRetry: () => void }) {
  const { t } = useLanguage();
  if (status === "offline") {
    return (
      <button type="button" onClick={onRetry} className="inline-flex items-center gap-1.5 text-xs text-danger hover:underline cursor-pointer max-w-full">
        <span className="w-2 h-2 rounded-full bg-danger shrink-0" aria-hidden />
        <span className="truncate">
          {t.engineOffline} · {t.retry}
        </span>
      </button>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-subtle max-w-full">
      <span className={cx("w-2 h-2 rounded-full shrink-0", status === "online" ? "bg-success" : "bg-line-strong animate-pulse")} aria-hidden />
      <span className="truncate">{status === "online" ? t.engineOnline : t.engineChecking}</span>
    </span>
  );
}
