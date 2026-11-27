import type { TriageResult } from "@/types";

/**
 * Opt-in, device-only assessment history.
 * Nothing is stored unless the user turns history on; turning it off deletes
 * everything. Data never leaves the browser (localStorage), and is capped.
 */
const KEY = "cureroute.history.v1";
const CONSENT_KEY = "cureroute.history.enabled";
const MAX_ENTRIES = 30;

export interface HistoryEntry {
  id: string;
  createdAt: number;
  language: string;
  /** What the user typed or said, in order. */
  inputs: string[];
  result: TriageResult;
}

export function historyEnabled(): boolean {
  try {
    return localStorage.getItem(CONSENT_KEY) === "1";
  } catch {
    return false;
  }
}

export function setHistoryEnabled(on: boolean): void {
  try {
    if (on) localStorage.setItem(CONSENT_KEY, "1");
    else {
      localStorage.removeItem(CONSENT_KEY);
      localStorage.removeItem(KEY);
    }
  } catch {
    /* storage unavailable */
  }
}

export function loadHistory(): HistoryEntry[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as HistoryEntry[]) : [];
    return Array.isArray(list) ? list.filter((e) => e && e.id && e.result) : [];
  } catch {
    return [];
  }
}

function write(list: HistoryEntry[]): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, MAX_ENTRIES)));
  } catch {
    /* quota exceeded or storage unavailable */
  }
}

export function addHistory(entry: HistoryEntry): HistoryEntry[] {
  if (!historyEnabled()) return [];
  const list = [entry, ...loadHistory().filter((e) => e.id !== entry.id)];
  write(list);
  return list.slice(0, MAX_ENTRIES);
}

export function removeHistory(id: string): HistoryEntry[] {
  const list = loadHistory().filter((e) => e.id !== id);
  write(list);
  return list;
}

export function clearHistory(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
