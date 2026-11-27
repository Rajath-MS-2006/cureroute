"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { postAudio } from "@/lib/nlp";
import { toUiError, type UiError } from "@/lib/errors";

export const MAX_RECORDING_SECONDS = 60;

export type VoiceState = "idle" | "recording" | "transcribing";

/** Pick a MediaRecorder container the current browser supports (Chrome/Firefox: webm, Safari: mp4). */
function pickRecorderFormat(): { mime: string; ext: string } {
  const candidates: [string, string][] = [
    ["audio/webm;codecs=opus", "webm"],
    ["audio/webm", "webm"],
    ["audio/mp4", "m4a"],
    ["audio/ogg;codecs=opus", "ogg"],
  ];
  if (typeof MediaRecorder !== "undefined") {
    for (const [mime, ext] of candidates) {
      if (MediaRecorder.isTypeSupported(mime)) return { mime, ext };
    }
  }
  return { mime: "", ext: "webm" };
}

/**
 * Records with MediaRecorder and transcribes on the backend (IndicWav2Vec / MMS).
 * The transcript is handed back for the user to review and edit — it is never
 * sent for triage automatically.
 */
export function useVoiceInput(language: string, onTranscript: (text: string) => void) {
  const [state, setState] = useState<VoiceState>("idle");
  const [seconds, setSeconds] = useState(0);
  const [error, setError] = useState<UiError | null>(null);
  const [warning, setWarning] = useState<string | null>(null);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardRef = useRef(false);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const langRef = useRef(language);
  const cbRef = useRef(onTranscript);
  useEffect(() => {
    langRef.current = language;
    cbRef.current = onTranscript;
  });

  const releaseMic = useCallback(() => {
    if (tickRef.current) clearInterval(tickRef.current);
    tickRef.current = null;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  }, []);

  useEffect(
    () => () => {
      discardRef.current = true;
      try {
        recorderRef.current?.stop();
      } catch {
        /* already stopped */
      }
      releaseMic();
      abortRef.current?.abort();
    },
    [releaseMic]
  );

  const stop = useCallback(() => {
    const r = recorderRef.current;
    if (r && r.state !== "inactive") r.stop();
  }, []);

  const cancel = useCallback(() => {
    discardRef.current = true;
    abortRef.current?.abort();
    stop();
    releaseMic();
    setState("idle");
  }, [stop, releaseMic]);

  const start = useCallback(async () => {
    setError(null);
    setWarning(null);
    if (typeof window !== "undefined" && !window.isSecureContext) {
      setError({ key: "micInsecure" });
      return;
    }
    if (typeof MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError({ key: "micUnsupported" });
      return;
    }
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e) {
      const name = e instanceof DOMException ? e.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") setError({ key: "micDenied" });
      else if (name === "NotFoundError" || name === "OverconstrainedError") setError({ key: "micNotFound" });
      else setError({ key: "micFailed" });
      return;
    }
    streamRef.current = stream;
    const { mime, ext } = pickRecorderFormat();
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    } catch {
      releaseMic();
      setError({ key: "micFailed" });
      return;
    }
    chunksRef.current = [];
    discardRef.current = false;

    recorder.ondataavailable = (e) => {
      if (e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onerror = () => {
      releaseMic();
      setState("idle");
      setError({ key: "micFailed" });
    };
    recorder.onstop = async () => {
      releaseMic();
      const blob = new Blob(chunksRef.current, { type: recorder.mimeType || mime || "audio/webm" });
      chunksRef.current = [];
      if (discardRef.current || blob.size === 0) {
        setState("idle");
        return;
      }
      setState("transcribing");
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      try {
        const res = await postAudio(blob, langRef.current, `recording.${ext}`, ctrl.signal);
        if (!res.transcript?.trim()) {
          setError({ key: "noSpeech", detail: res.warning ?? undefined });
        } else {
          if (res.warning) setWarning(res.warning);
          cbRef.current(res.transcript.trim());
        }
      } catch (e) {
        const ue = toUiError(e);
        if (ue) setError(ue);
      } finally {
        abortRef.current = null;
        setState("idle");
      }
    };

    recorderRef.current = recorder;
    recorder.start();
    setSeconds(0);
    setState("recording");
    const started = Date.now();
    tickRef.current = setInterval(() => {
      const s = Math.floor((Date.now() - started) / 1000);
      setSeconds(s);
      if (s >= MAX_RECORDING_SECONDS && recorder.state !== "inactive") recorder.stop();
    }, 250);
  }, [releaseMic]);

  return { state, seconds, error, setError, warning, start, stop, cancel };
}
