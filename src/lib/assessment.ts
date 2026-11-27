import type { TriageResult, Urgency } from "@/types";

export interface ReportSection {
  heading: string;
  paragraphs: string[];
  items: string[];
}

export interface ParsedReport {
  sections: ReportSection[];
  disclaimer: string | null;
}

/**
 * Parse the small, fixed markdown dialect produced by nlp-backend/pipeline/triage.py
 * (`## heading`, `- item`, paragraphs, `**bold**`) into structured sections.
 * Rendering then happens as React elements — never as raw HTML — so model output
 * can't inject markup.
 */
export function parseReport(markdown: string): ParsedReport {
  const sections: ReportSection[] = [];
  let disclaimer: string | null = null;
  let current: ReportSection | null = null;
  const ensure = () => {
    if (!current) {
      current = { heading: "", paragraphs: [], items: [] };
      sections.push(current);
    }
    return current;
  };
  for (const raw of (markdown || "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith("## ")) {
      current = { heading: line.slice(3).replace(/^[^\p{L}\p{N}]+/u, "").trim(), paragraphs: [], items: [] };
      sections.push(current);
    } else if (line.startsWith("⚠️") || /^\W*(MEDICAL DISCLAIMER)/i.test(line)) {
      disclaimer = line.replace(/^⚠️\s*/, "");
    } else if (/^[-*•]\s+/.test(line)) {
      ensure().items.push(line.replace(/^[-*•]\s+/, ""));
    } else {
      ensure().paragraphs.push(line.replace(/^>\s*/, ""));
    }
  }
  return { sections, disclaimer };
}

/** Remove markdown syntax for plain-text copy/export/speech. */
export function stripMarkdown(text: string): string {
  return text
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/\*(.+?)\*/g, "$1")
    .replace(/^>\s*/gm, "")
    .replace(/[🚨⚠️]/gu, "")
    .trim();
}

/**
 * Map the backend's result onto four care levels.
 * - emergency: the backend's red-flag screen fired (status "emergency")
 * - urgent:    reported severity maps to "high" (8–10/10, "severe", ...)
 * - routine:   "medium" — includes the backend's cautious default when severity was not given
 * - selfcare:  "low"
 */
export function urgencyOf(r: Pick<TriageResult, "status" | "severity">): Urgency {
  if (r.status === "emergency") return "emergency";
  if (r.severity === "high") return "urgent";
  if (r.severity === "medium") return "routine";
  return "selfcare";
}

export function severityWasUnspecified(r: Pick<TriageResult, "slots">): boolean {
  const v = (r.slots?.severity || "").toLowerCase();
  return !v || v === "unspecified" || v === "unknown";
}

export function cleanSlot(v: string | null | undefined): string | null {
  if (!v) return null;
  const s = v.trim();
  return s && s.toLowerCase() !== "unspecified" ? s : null;
}
