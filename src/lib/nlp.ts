// Client for the local FastAPI NLP backend (nlp-backend/main.py).
// Base URL is configurable through NEXT_PUBLIC_NLP_API_URL (see .env.local).

export const NLP_BASE = (process.env.NEXT_PUBLIC_NLP_API_URL || "http://localhost:8000").replace(/\/$/, "");

/** Local models can be slow on CPU (BioGPT, MMS-1B ASR, LLaVA), so the budgets are generous. */
export const TIMEOUTS = { text: 180_000, audio: 180_000, image: 300_000, rerender: 120_000 } as const;

export type TriageStatus = "needs_info" | "complete" | "emergency";
export type Slot = "symptoms" | "duration" | "severity";

export interface TriageTextResponse {
  session_id: string;
  status: TriageStatus;
  language: string;
  response_language: string;
  message: string;
  message_en: string;
  severity: "low" | "medium" | "high";
  requires_doctor: boolean;
  audio_url: string | null;
  slots: Record<string, string | null>;
  slots_display?: Record<string, string | null>;
  missing_slots: string[];
  summary_en?: string | null;
  red_flags?: string[];
  translation_quality: "ok" | "low";
  allergies: string[];
  dialog_engine: string;
  ner_mode: string;
  degraded: string[];
}

export interface AudioResponse {
  transcript: string;
  language: string;
  model: string;
  duration_seconds: number;
  warning: string | null;
}

export interface ImageResponse {
  allergies: string[];
  medications: string[];
  raw_text: string;
  needs_verification: boolean;
}

/** Server answered with an error status. `detail` is the backend's (English, technical) message. */
export class NlpError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

/** The request ran longer than its budget. */
export class NlpTimeoutError extends Error {}
/** The user cancelled the request. */
export class NlpAbortError extends Error {}
/** The backend could not be reached at all. */
export class NlpNetworkError extends Error {}

async function parse<T>(res: Response): Promise<T> {
  if (res.ok) {
    try {
      return (await res.json()) as T;
    } catch {
      throw new NlpError("The server returned an unreadable response.", res.status);
    }
  }
  let detail = `Request failed (${res.status})`;
  try {
    const body = await res.json();
    if (typeof body?.detail === "string") detail = body.detail;
    else if (Array.isArray(body?.detail)) detail = body.detail.map((d: { msg?: string }) => d.msg).join("; ");
  } catch {
    /* non-JSON error body */
  }
  throw new NlpError(detail, res.status);
}

/** fetch + timeout + optional user cancellation, with errors mapped to typed classes. */
async function request<T>(path: string, init: RequestInit, timeoutMs: number, signal?: AbortSignal): Promise<T> {
  const ctrl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    ctrl.abort();
  }, timeoutMs);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(`${NLP_BASE}${path}`, { ...init, signal: ctrl.signal });
    return await parse<T>(res);
  } catch (e) {
    if (e instanceof NlpError) throw e;
    if (ctrl.signal.aborted) {
      if (timedOut) throw new NlpTimeoutError("timeout");
      throw new NlpAbortError("aborted");
    }
    throw new NlpNetworkError(e instanceof Error ? e.message : "network");
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export function makeSessionId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  // crypto.randomUUID is unavailable on plain-http LAN origins
  return "s-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
}

export function postAudio(blob: Blob, language: string, filename: string, signal?: AbortSignal) {
  const form = new FormData();
  form.append("audio", blob, filename);
  form.append("language", language);
  return request<AudioResponse>("/api/triage/audio", { method: "POST", body: form }, TIMEOUTS.audio, signal);
}

export function postText(sessionId: string, text: string, language: string, wantAudio: boolean, signal?: AbortSignal) {
  return request<TriageTextResponse>(
    "/api/triage/text",
    json({ session_id: sessionId, text, language, want_audio: wantAudio }),
    TIMEOUTS.text,
    signal
  );
}

export function postImage(sessionId: string, dataUrl: string, signal?: AbortSignal) {
  return request<ImageResponse>(
    "/api/triage/image",
    json({ session_id: sessionId, image_base64: dataUrl }),
    TIMEOUTS.image,
    signal
  );
}

export function postRerender(sessionId: string, language: string, wantAudio: boolean, signal?: AbortSignal) {
  return request<TriageTextResponse>(
    "/api/triage/rerender",
    json({ session_id: sessionId, language, want_audio: wantAudio }),
    TIMEOUTS.rerender,
    signal
  );
}

export interface Capabilities {
  triage: boolean;
  translation: boolean;
  voice: boolean;
  vision: boolean;
  tts: boolean;
  /** POST /api/speak: read-aloud voice for any text in en/hi/kn/ta/te. */
  speech: boolean;
  /** Hand-translated phrasebook: hi/kn/ta/te answers and keyword understanding without an MT model. */
  phrasebook: boolean;
}

/** Older backends don't report capabilities; assume the full local pipeline. */
const FULL: Capabilities = { triage: true, translation: true, voice: true, vision: true, tts: true, speech: false, phrasebook: false };

/** Returns the server's capabilities, or null when it can't be reached. */
export async function checkHealth(timeoutMs = 8000): Promise<Capabilities | null> {
  try {
    const res = await fetch(`${NLP_BASE}/health`, { signal: AbortSignal.timeout(timeoutMs) });
    if (!res.ok) return null;
    const body = await res.json().catch(() => ({}));
    return { ...FULL, ...(body?.capabilities ?? {}) };
  } catch {
    return null;
  }
}

export function absoluteAudioUrl(path: string | null): string | undefined {
  if (!path) return undefined;
  return path.startsWith("http") ? path : `${NLP_BASE}${path}`;
}

export async function postReset(sessionId: string): Promise<void> {
  try {
    await fetch(`${NLP_BASE}/api/triage/reset`, json({ session_id: sessionId }));
  } catch {
    /* best effort */
  }
}

/** Speak `text` in `language`'s voice on the server. Returns MP3 audio. */
export async function postSpeak(text: string, language: string, signal?: AbortSignal): Promise<Blob> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45_000);
  const onAbort = () => ctrl.abort();
  signal?.addEventListener("abort", onAbort);
  try {
    const res = await fetch(`${NLP_BASE}/api/speak`, { ...json({ text, language }), signal: ctrl.signal });
    if (!res.ok) throw new NlpError(`Speech failed (${res.status})`, res.status);
    return await res.blob();
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener("abort", onAbort);
  }
}

/** Share allergies/medicines read on the device (no image) so advice avoids them. Best effort. */
export async function postAllergies(sessionId: string, allergies: string[], medications: string[]): Promise<boolean> {
  try {
    const res = await fetch(`${NLP_BASE}/api/triage/allergies`, json({ session_id: sessionId, allergies, medications }));
    return res.ok;
  } catch {
    return false;
  }
}
