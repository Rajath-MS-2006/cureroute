import type { Slot } from "@/lib/nlp";

export type FacilityType = "pharmacy" | "hospital" | "clinic";

export interface Pharmacy {
  id: number;
  name: string;
  lat: number;
  lng: number;
  address: string;
  amenity?: string;
  phone?: string | null;
  inStock: string[];
}

export type Severity = "low" | "medium" | "high";

/** A finished triage result as returned by /api/triage/text (status complete | emergency) or /rerender. */
export interface TriageResult {
  status: "complete" | "emergency";
  severity: Severity;
  requires_doctor: boolean;
  /** Markdown produced by nlp-backend/pipeline/triage.py, in `responseLanguage`. */
  message: string;
  responseLanguage: string;
  /** English version, present when the answer was machine-translated. */
  englishText?: string;
  /** "low" when the MarianMT model for the target language is known to be weak (kn/ta/te). */
  translationQuality?: "ok" | "low";
  /** Absolute URL of FastSpeech2 audio for this result (when the TTS model is available). */
  audioUrl?: string;
  slots: Partial<Record<Slot, string | null>>;
  /** Slot values written in the result's UI language (from the backend phrasebook). */
  slotsDisplay?: Partial<Record<Slot, string | null>>;
  redFlags: string[];
  allergies: string[];
  createdAt: number;
}

export type Urgency = "emergency" | "urgent" | "routine" | "selfcare";

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  /** For assistant follow-ups: which slot the question asks for, so it can be re-shown in another language. */
  slot?: Slot;
  via?: "text" | "voice" | "quick";
}
