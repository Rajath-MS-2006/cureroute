import { urgencyOf } from "@/lib/assessment";
import type { TriageResult, Urgency } from "@/types";
import type { MoreStrings } from "@/i18n/more";

export type AgeGroup = "infant" | "child" | "adult" | "elderly";
export type Condition = "diabetes" | "heart" | "asthma" | "kidney" | "immuno";

/** Optional details about the person, given before the assessment. Never sent to the server. */
export interface Profile {
  age?: AgeGroup;
  pregnant?: boolean;
  /** Temperature in °C (°F input is converted). */
  tempC?: number | null;
  conditions: Condition[];
}

export const EMPTY_PROFILE: Profile = { conditions: [] };

export function hasProfile(p?: Profile | null): boolean {
  return !!p && (!!p.age || !!p.pregnant || p.tempC != null || p.conditions.length > 0);
}

/** "38.5", "101 F", "39°C" -> °C. Values above 45 are read as °F. */
export function parseTemperature(input: string): number | null {
  const m = input.replace(",", ".").match(/(\d{2,3}(?:\.\d)?)/);
  if (!m) return null;
  let v = Number(m[1]);
  if (/f/i.test(input) || v > 45) v = ((v - 32) * 5) / 9;
  if (v < 30 || v > 45) return null;
  return Math.round(v * 10) / 10;
}

type AlertKey = Extract<keyof MoreStrings, `alert_${string}`>;
export interface RiskAlert {
  key: AlertKey;
  level: "emergency" | "urgent";
}

const RANK: Record<Urgency, number> = { selfcare: 0, routine: 1, urgent: 2, emergency: 3 };

/**
 * Conservative, rule-based adjustments using the person's details and the recorded
 * symptoms (English canonical names from the backend). Rules can only RAISE urgency.
 * Sources: standard red-flag guidance (e.g. NICE fever-in-under-5s, meningitis signs,
 * pregnancy and chronic-disease sick-day advice). Needs clinical review.
 */
export function assessRisk(result: Pick<TriageResult, "slots" | "status">, profile: Profile | undefined, texts: string[] = []) {
  const alerts: RiskAlert[] = [];
  if (!profile && !texts.length) return { alerts, raise: null as Urgency | null };
  const p = profile ?? EMPTY_PROFILE;
  const blob = `${result.slots?.symptoms ?? ""} ${texts.join(" ")}`.toLowerCase();
  const has = (...words: string[]) => words.some((w) => blob.includes(w));

  const fever = has("fever", "temperature", "chills") || (p.tempC != null && p.tempC >= 38);
  const t = p.tempC;
  const add = (key: AlertKey, level: RiskAlert["level"]) => {
    if (!alerts.some((a) => a.key === key)) alerts.push({ key, level });
  };

  if (fever && p.age === "infant") add("alert_infantFever", "urgent");
  if (t != null && t < 35) add("alert_lowTemp", "emergency");
  if (t != null && t >= 40) add("alert_veryHighTemp", "urgent");
  else if (t != null && t >= 39 && (p.age === "child" || p.age === "infant" || p.age === "elderly")) add("alert_highTempVulnerable", "urgent");
  if (has("headache") && fever && has("neck pain", "stiff neck", "neck stiff")) add("alert_meningitis", "emergency");
  if (fever && has("rash")) add("alert_feverRash", "urgent");
  if (p.pregnant && has("stomach pain", "abdominal", "belly", "headache", "dizziness", "vomiting", "swelling", "bleeding")) add("alert_pregnancy", "urgent");
  if (p.conditions.includes("asthma") && has("cough", "breath", "wheez")) add("alert_asthma", "urgent");
  if (p.conditions.includes("heart") && has("chest", "breath", "dizziness", "swelling", "fatigue", "palpitation")) add("alert_heart", "urgent");
  if (p.conditions.includes("diabetes") && (fever || has("vomiting", "diarrhea", "diarrhoea", "dizziness", "loss of appetite"))) add("alert_diabetes", "urgent");
  if (has("vomiting", "diarrhea", "diarrhoea", "loose motion") && (p.age === "infant" || p.age === "child" || p.age === "elderly")) add("alert_dehydration", "urgent");
  if ((p.conditions.includes("immuno") || p.conditions.includes("kidney")) && fever) add("alert_lowImmunity", "urgent");
  if (p.age === "elderly" && has("dizziness", "fever", "weakness", "confusion") && !alerts.length) add("alert_elderly", "urgent");

  const raise: Urgency | null = alerts.some((a) => a.level === "emergency") ? "emergency" : alerts.length ? "urgent" : null;
  return { alerts, raise };
}

/** Never lowers the backend's urgency. */
export function combineUrgency(base: Urgency, raise: Urgency | null): Urgency {
  return raise && RANK[raise] > RANK[base] ? raise : base;
}


/** The urgency shown to the person: the backend's level, raised (never lowered) by the risk rules. */
export function finalUrgency(r: TriageResult): Urgency {
  return combineUrgency(urgencyOf(r), assessRisk(r, r.profile, r.inputs ?? []).raise);
}

/** 0-10 severity from "7/10" or a word, for comparing two checks. */
export function severityScore(v?: string | null): number | null {
  if (!v) return null;
  const m = v.match(/(\d{1,2})\s*\/\s*10/);
  if (m) return Number(m[1]);
  const w = v.toLowerCase();
  if (/mild|slight|minor/.test(w)) return 2;
  if (/moderate|medium/.test(w)) return 5;
  if (/severe|unbearable|terrible|intense|extreme|worst|very bad/.test(w)) return 8;
  return null;
}

export type Trend = "better" | "same" | "worse";

/** Compare two checks of overlapping symptoms: urgency first, then reported severity. */
export function compareChecks(prev: TriageResult, now: TriageResult): Trend {
  const order: Urgency[] = ["selfcare", "routine", "urgent", "emergency"];
  const du = order.indexOf(finalUrgency(now)) - order.indexOf(finalUrgency(prev));
  if (du !== 0) return du > 0 ? "worse" : "better";
  const a = severityScore(prev.slots.severity);
  const b = severityScore(now.slots.severity);
  if (a != null && b != null && Math.abs(b - a) >= 2) return b > a ? "worse" : "better";
  return "same";
}

export function sharesSymptoms(a: TriageResult, b: TriageResult): boolean {
  const set = (r: TriageResult) => new Set((r.slots.symptoms ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean));
  const A = set(a);
  return [...set(b)].some((s) => A.has(s));
}
