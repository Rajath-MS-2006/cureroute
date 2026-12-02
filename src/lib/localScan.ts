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
/** "dolo 650 mg" -> "Dolo 650 mg": capitalise words, keep units (mg, ml, mcg, g) lower case. */
const title = (s: string) =>
  s.replace(/\b\w+/g, (w) => (/^(mg|ml|mcg|g|iu)$/i.test(w) ? w.toLowerCase() : w.charAt(0).toUpperCase() + w.slice(1)));

export function extract(text: string): { allergies: string[]; medications: string[] } {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const allergies = new Set<string>();
  const medications = new Set<string>();

  // Allergies: only from lines that mention allergy (and the line right after, for "Allergies:" headers).
  lines.forEach((line, i) => {
    if (!ALLERGY_WORDS.test(line)) return;
    if (/\b(nil|none|no known|nkda|nka)\b/i.test(line)) return;
    const scope = `${line} ${lines[i + 1] ?? ""}`.toLowerCase();
    for (const a of ALLERGENS) if (new RegExp(`\\b${esc(a)}\\b`).test(scope)) allergies.add(title(a));
  });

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
