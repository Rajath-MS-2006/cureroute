"use client";

import type { LanguageCode } from "@/context/LanguageContext";

/**
 * Read a prescription entirely in the browser: OCR with Tesseract.js (images) and
 * PDF.js (first PDF page rendered to a canvas). The file never leaves the device;
 * only the short list of allergies found is shared with the triage server.
 *
 * Extraction is deliberately conservative keyword matching - OCR misreads handwriting,
 * so the UI always asks the person to check and correct the result.
 */

export interface ScanResult {
  text: string;
  allergies: string[];
  medications: string[];
}

export type ScanProgress = (stage: "loading" | "reading", pct: number) => void;

const OCR_LANG: Record<LanguageCode, string | null> = { en: null, hi: "hin", kn: "kan", ta: "tam", te: "tel" };

/** Allergens the triage safety filter knows (nlp-backend/pipeline/safety.py ALLERGEN_ALIASES). */
const ALLERGENS = [
  "penicillin", "amoxicillin", "ampicillin", "augmentin", "cloxacillin", "sulfa", "sulpha", "sulfonamide",
  "cotrimoxazole", "aspirin", "ecosprin", "nsaid", "ibuprofen", "brufen", "combiflam", "diclofenac", "voveran",
  "naproxen", "paracetamol", "acetaminophen", "cephalosporin", "cefixime", "ceftriaxone", "cephalexin",
  "codeine", "latex", "honey", "ginger", "cetirizine", "antihistamine", "peanut", "egg", "milk", "lactose",
  "iodine", "contrast", "morphine", "tramadol", "metronidazole", "ciprofloxacin", "azithromycin",
];

/** Common Indian prescription medicines (generic and brand names). */
const MEDICINES = [
  "paracetamol", "dolo", "crocin", "calpol", "amoxicillin", "augmentin", "azithromycin", "azee", "cefixime",
  "ciprofloxacin", "cetirizine", "levocetirizine", "montelukast", "pantoprazole", "pan 40", "omeprazole",
  "rabeprazole", "ranitidine", "domperidone", "ondansetron", "metformin", "glimepiride", "insulin", "amlodipine",
  "telmisartan", "losartan", "atorvastatin", "rosuvastatin", "aspirin", "ecosprin", "clopidogrel", "ibuprofen",
  "diclofenac", "aceclofenac", "combiflam", "metronidazole", "albendazole", "ors", "vitamin d", "calcium",
  "b complex", "iron", "folic acid", "salbutamol", "budesonide", "prednisolone", "levothyroxine", "thyronorm",
];

const ALLERGY_WORDS = /allerg|एलर्जी|ಅಲರ್ಜಿ|ஒவ்வாமை|అలెర్జీ|అలర్జీ/i;
const DOSE_LINE = /^\s*(?:\d+[.)]\s*)?(?:tab|tablet|cap|capsule|syp|syrup|inj|injection|t\.|c\.|oint|drops?)\b/i;

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const ACRONYMS = /^(ors|iv|sos|od|bd|tds|hs)$/i;
/** "dolo 650 mg" -> "Dolo 650 mg": capitalise words, keep units lower case and acronyms (ORS) upper case. */
const title = (s: string) =>
  s.replace(/\b\w+/g, (w) =>
    /^(mg|ml|mcg|g|iu)$/i.test(w) ? w.toLowerCase() : ACRONYMS.test(w) ? w.toUpperCase() : w.charAt(0).toUpperCase() + w.slice(1)
  );

/** True if a and b differ by at most one inserted, deleted or substituted letter. */
function oneEdit(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  let j = 0;
  let edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else {
      i++;
      j++;
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Allergens named in `scope`, tolerating one OCR slip ("lbuprofen") for names of 6+ letters. */
function allergensIn(scope: string): string[] {
  const words = scope.toLowerCase().match(/[a-z]+/g) ?? [];
  const found: string[] = [];
  for (const a of ALLERGENS) {
    const exact = new RegExp(`\\b${esc(a)}\\b`).test(scope.toLowerCase());
    const fuzzy = !a.includes(" ") && a.length >= 6 && words.some((w) => w.length >= 5 && oneEdit(w, a));
    if (exact || fuzzy) found.push(a);
  }
  return found;
}

export function extract(text: string): { allergies: string[]; medications: string[] } {
  // Common OCR misreads of the unit "ml" ("5 Mi", "5 rnl", "5 m1").
  const clean = text.replace(/\b(\d+(?:\.\d+)?)\s*(?:mi|rnl|m1|mI)\b/gi, "$1 ml");
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const allergies = new Set<string>();
  const medications = new Set<string>();

  // Allergies: only from lines that mention allergy. The next line is read too, but only when the
  // allergy line is a bare heading ("Allergies:") - otherwise a medicine line could be misread as an allergy.
  lines.forEach((line, i) => {
    if (!ALLERGY_WORDS.test(line)) return;
    if (/\b(nil|none|no known|nkda|nka)\b/i.test(line)) return;
    let found = allergensIn(line);
    if (!found.length && /:\s*$/.test(line) && lines[i + 1] && !DOSE_LINE.test(lines[i + 1])) found = allergensIn(lines[i + 1]);
    for (const a of found) allergies.add(title(a));
  });
  text = clean;

  // Medicines: known names anywhere, plus the name on "Tab./Cap./Syp." lines.
  const low = text.toLowerCase();
  for (const m of MEDICINES) if (new RegExp(`\\b${esc(m)}\\b`).test(low)) medications.add(title(m));
  for (const line of lines) {
    if (!DOSE_LINE.test(line)) continue;
    const name = line
      .replace(DOSE_LINE, "")
      .replace(/[^A-Za-z0-9 .+-]/g, " ")
      .trim()
      .split(/\s+/)
      .slice(0, 3) // name + strength, e.g. "Amoxicillin 500 mg"
      .join(" ");
    if (name.length >= 3 && /[a-z]{3,}/i.test(name)) medications.add(title(name.toLowerCase()));
  }
  // An allergen is not also a "current medicine".
  for (const a of allergies) medications.delete(a);
  // Keep the most specific entry: drop "Dolo" when "Dolo 650 mg" is also there.
  const meds = [...medications];
  const specific = meds.filter((m) => !meds.some((o) => o !== m && o.toLowerCase().startsWith(`${m.toLowerCase()} `)));
  return { allergies: [...allergies].slice(0, 15), medications: specific.slice(0, 15) };
}

async function pdfFirstPage(file: File): Promise<HTMLCanvasElement> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/build/pdf.worker.min.mjs", import.meta.url).toString();
  const task = pdfjs.getDocument({ data: new Uint8Array(await file.arrayBuffer()) });
  const doc = await task.promise;
  const page = await doc.getPage(1);
  const viewport = page.getViewport({ scale: 2 });
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  await task.destroy();
  return canvas;
}

export async function scanPrescription(
  file: File,
  uiLanguage: LanguageCode,
  onProgress?: ScanProgress,
  signal?: AbortSignal
): Promise<ScanResult> {
  const { createWorker } = await import("tesseract.js");
  const langs = ["eng", OCR_LANG[uiLanguage]].filter(Boolean) as string[];
  onProgress?.("loading", 0);
  const worker = await createWorker(langs, 1, {
    logger: (m: { status: string; progress: number }) => {
      if (m.status === "recognizing text") onProgress?.("reading", Math.round(m.progress * 100));
      else onProgress?.("loading", Math.round(m.progress * 100));
    },
  });
  const stop = () => void worker.terminate();
  signal?.addEventListener("abort", stop);
  try {
    const image = file.type === "application/pdf" ? await pdfFirstPage(file) : file;
    if (signal?.aborted) throw new DOMException("aborted", "AbortError");
    const { data } = await worker.recognize(image);
    const text = data.text ?? "";
    return { text, ...extract(text) };
  } finally {
    signal?.removeEventListener("abort", stop);
    void worker.terminate();
  }
}
