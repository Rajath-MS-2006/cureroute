"use client";

import { useSyncExternalStore } from "react";
import { LANGUAGE_MAP, type LanguageCode } from "@/context/LanguageContext";
import { postSpeak } from "@/lib/nlp";

/**
 * One app-wide "read aloud" player. Text is spoken as a list of segments, each in
 * its own language, so a Kannada sentence is always read by a Kannada voice:
 *   1. a ready-made audio URL (FastSpeech2 from the full backend), else
 *   2. the server's neural voice for that language (POST /api/speak), else
 *   3. a browser voice for that exact language, else
 *   4. skipped and reported as missing — never read by a voice of another language.
 */
export interface SpeechSegment {
  lang: LanguageCode;
  text: string;
  audioUrl?: string;
}

interface SpeakerState {
  /** Which button is currently playing (null when idle). */
  playingId: string | null;
  /** Which button is fetching its first audio. */
  loadingId: string | null;
  /** Languages that had no voice on this device the last time something was read. */
  missing: LanguageCode[];
  /** Playback speed, 0.5x - 2x, remembered on this device. */
  rate: number;
}

export const MIN_RATE = 0.5;
export const MAX_RATE = 2;
const RATE_KEY = "cureroute.speechRate";

function storedRate(): number {
  try {
    const v = Number(localStorage.getItem(RATE_KEY));
    return v >= MIN_RATE && v <= MAX_RATE ? v : 1;
  } catch {
    return 1;
  }
}

let state: SpeakerState = { playingId: null, loadingId: null, missing: [], rate: typeof window === "undefined" ? 1 : storedRate() };
const listeners = new Set<() => void>();
const set = (patch: Partial<SpeakerState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Change the speed; applies immediately to audio that is already playing. */
export function setSpeechRate(rate: number) {
  const r = Math.min(MAX_RATE, Math.max(MIN_RATE, Math.round(rate * 20) / 20));
  set({ rate: r });
  if (currentAudio) currentAudio.playbackRate = r;
  try {
    localStorage.setItem(RATE_KEY, String(r));
  } catch {
    /* storage unavailable */
  }
}

let run = 0;
let currentAudio: HTMLAudioElement | null = null;
let abort: AbortController | null = null;

const hasSynth = () => typeof window !== "undefined" && "speechSynthesis" in window;

export function stopSpeaking() {
  run++;
  abort?.abort();
  abort = null;
  currentAudio?.pause();
  currentAudio = null;
  if (hasSynth()) window.speechSynthesis.cancel();
  set({ playingId: null, loadingId: null });
}

/** Chrome fills the voice list asynchronously; wait briefly for it. */
async function voices(): Promise<SpeechSynthesisVoice[]> {
  if (!hasSynth()) return [];
  const now = window.speechSynthesis.getVoices();
  if (now.length) return now;
  return new Promise((resolve) => {
    const done = () => resolve(window.speechSynthesis.getVoices());
    window.speechSynthesis.addEventListener("voiceschanged", done, { once: true });
    setTimeout(done, 1200);
  });
}

/** Only a voice for the same language counts; prefer natural/online voices. */
async function voiceFor(lang: LanguageCode): Promise<SpeechSynthesisVoice | null> {
  const locale = LANGUAGE_MAP[lang].locale.toLowerCase();
  const list = (await voices()).filter((v) => v.lang.replace("_", "-").toLowerCase().split("-")[0] === lang);
  if (!list.length) return null;
  const score = (v: SpeechSynthesisVoice) =>
    (v.lang.replace("_", "-").toLowerCase() === locale ? 2 : 0) + (/natural|online|google|neural/i.test(v.name) ? 1 : 0);
  return [...list].sort((a, b) => score(b) - score(a))[0];
}

function playUrl(url: string, myRun: number): Promise<boolean> {
  return new Promise((resolve) => {
    if (myRun !== run) return resolve(true);
    const a = new Audio(url);
    a.preservesPitch = true; // faster/slower without sounding chipmunk-like
    a.playbackRate = state.rate;
    currentAudio = a;
    a.onended = () => resolve(true);
    a.onerror = () => resolve(false);
    a.play().catch(() => resolve(false));
  });
}

/** Browsers cut long utterances off, so speak sentence-sized chunks. */
function chunks(text: string): string[] {
  const parts = text.split(/(?<=[.!?।])\s+/).filter(Boolean);
  const out: string[] = [];
  for (const p of parts) {
    if (out.length && (out[out.length - 1] + " " + p).length < 220) out[out.length - 1] += " " + p;
    else out.push(p);
  }
  return out;
}

async function playBrowser(text: string, voice: SpeechSynthesisVoice, myRun: number) {
  for (const c of chunks(text)) {
    if (myRun !== run) return;
    await new Promise<void>((resolve) => {
      const u = new SpeechSynthesisUtterance(c);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = state.rate; // browser voices pick up a new speed from the next sentence
      u.onend = () => resolve();
      u.onerror = () => resolve();
      window.speechSynthesis.speak(u);
    });
  }
}

export async function speak(id: string, segments: SpeechSegment[], serverSpeech: boolean) {
  stopSpeaking();
  const myRun = ++run;
  const ctrl = new AbortController();
  abort = ctrl;
  const segs = segments.filter((s) => s.text.trim());
  set({ playingId: id, loadingId: id, missing: [] });

  // Fetch every segment's server audio up front so there are no gaps between languages.
  const urls = segs.map((s) =>
    s.audioUrl
      ? Promise.resolve<string | null>(s.audioUrl)
      : serverSpeech
        ? postSpeak(s.text, s.lang, ctrl.signal)
            .then((b) => URL.createObjectURL(b))
            .catch(() => null)
        : Promise.resolve<string | null>(null)
  );

  const missing: LanguageCode[] = [];
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    const url = await urls[i];
    if (myRun !== run) return;
    if (i === 0) set({ loadingId: null });
    if (url) {
      const ok = await playUrl(url, myRun);
      if (!seg.audioUrl) URL.revokeObjectURL(url);
      if (myRun !== run) return;
      if (ok) continue;
    }
    const voice = await voiceFor(seg.lang);
    if (myRun !== run) return;
    if (voice) await playBrowser(seg.text, voice, myRun);
    else if (!missing.includes(seg.lang)) missing.push(seg.lang);
  }
  if (myRun === run) set({ playingId: null, loadingId: null, missing });
}

export function useSpeaker() {
  const s = useSyncExternalStore(subscribe, () => state, () => state);
  return { ...s, speak, stop: stopSpeaking, setRate: setSpeechRate };
}

/** Plain text for speaking: no markdown, emoji or warning signs. */
export function speakable(text: string): string {
  return text
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/[\u{1F300}-\u{1FAFF}☀-➿️]/gu, "")
    .replace(/\s*\n+\s*/g, ". ")
    .replace(/\.\s*\./g, ".")
    .trim();
}
