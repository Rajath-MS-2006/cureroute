"use client";

import { useState } from "react";
import { useLanguage, type LanguageCode } from "@/context/LanguageContext";
import type { MoreStrings } from "@/i18n/more";
import { cx } from "@/components/ui";

type Part = "head" | "eyes" | "ears" | "throat" | "neck" | "chest" | "stomach" | "arms" | "legs" | "back" | "skin" | "whole";

/** Symptom phrase added for each body part — the same words the backend phrasebook understands. */
const WORDS: Record<LanguageCode, Record<Part, string>> = {
  en: { head: "headache", eyes: "eye pain", ears: "earache", throat: "sore throat", neck: "neck pain", chest: "chest pain", stomach: "stomach pain", arms: "joint pain", legs: "knee pain", back: "back pain", skin: "rash", whole: "body ache" },
  hi: { head: "सिरदर्द", eyes: "आंख में दर्द", ears: "कान दर्द", throat: "गले में खराश", neck: "गर्दन में दर्द", chest: "सीने में दर्द", stomach: "पेट दर्द", arms: "जोड़ों में दर्द", legs: "घुटने में दर्द", back: "कमर दर्द", skin: "दाने", whole: "बदन दर्द" },
  kn: { head: "ತಲೆನೋವು", eyes: "ಕಣ್ಣು ನೋವು", ears: "ಕಿವಿ ನೋವು", throat: "ಗಂಟಲು ನೋವು", neck: "ಕುತ್ತಿಗೆ ನೋವು", chest: "ಎದೆ ನೋವು", stomach: "ಹೊಟ್ಟೆ ನೋವು", arms: "ಕೀಲು ನೋವು", legs: "ಮಂಡಿ ನೋವು", back: "ಬೆನ್ನು ನೋವು", skin: "ದದ್ದು", whole: "ಮೈಕೈ ನೋವು" },
  ta: { head: "தலைவலி", eyes: "கண் வலி", ears: "காது வலி", throat: "தொண்டை வலி", neck: "கழுத்து வலி", chest: "நெஞ்சு வலி", stomach: "வயிற்று வலி", arms: "மூட்டு வலி", legs: "முழங்கால் வலி", back: "முதுகு வலி", skin: "தடிப்பு", whole: "உடல் வலி" },
  te: { head: "తలనొప్పి", eyes: "కంటి నొప్పి", ears: "చెవి నొప్పి", throat: "గొంతు నొప్పి", neck: "మెడ నొప్పి", chest: "ఛాతీ నొప్పి", stomach: "కడుపు నొప్పి", arms: "కీళ్ల నొప్పి", legs: "మోకాలి నొప్పి", back: "వెన్నునొప్పి", skin: "దద్దుర్లు", whole: "ఒళ్ళు నొప్పులు" },
};

const LABEL: Record<Part, keyof MoreStrings> = {
  head: "body_head", eyes: "body_eyes", ears: "body_ears", throat: "body_throat", neck: "body_neck", chest: "body_chest",
  stomach: "body_stomach", arms: "body_arms", legs: "body_legs", back: "body_back", skin: "body_skin", whole: "body_whole",
};

/** Tappable SVG shapes, roughly a standing figure in a 160x300 box. */
const FRONT: { part: Part; el: "circle" | "rect" | "ellipse"; a: Record<string, number> }[] = [
  { part: "head", el: "circle", a: { cx: 80, cy: 32, r: 24 } },
  { part: "eyes", el: "rect", a: { x: 66, y: 24, width: 28, height: 10, rx: 5 } },
  { part: "ears", el: "ellipse", a: { cx: 54, cy: 34, rx: 5, ry: 9 } },
  { part: "ears", el: "ellipse", a: { cx: 106, cy: 34, rx: 5, ry: 9 } },
  { part: "throat", el: "rect", a: { x: 70, y: 56, width: 20, height: 16, rx: 6 } },
  { part: "chest", el: "rect", a: { x: 50, y: 74, width: 60, height: 50, rx: 14 } },
  { part: "stomach", el: "rect", a: { x: 54, y: 126, width: 52, height: 54, rx: 14 } },
  { part: "arms", el: "rect", a: { x: 26, y: 78, width: 20, height: 108, rx: 10 } },
  { part: "arms", el: "rect", a: { x: 114, y: 78, width: 20, height: 108, rx: 10 } },
  { part: "legs", el: "rect", a: { x: 56, y: 184, width: 22, height: 108, rx: 10 } },
  { part: "legs", el: "rect", a: { x: 82, y: 184, width: 22, height: 108, rx: 10 } },
];
const BACK: typeof FRONT = [
  { part: "head", el: "circle", a: { cx: 80, cy: 32, r: 24 } },
  { part: "neck", el: "rect", a: { x: 70, y: 56, width: 20, height: 16, rx: 6 } },
  { part: "back", el: "rect", a: { x: 50, y: 74, width: 60, height: 106, rx: 14 } },
  { part: "arms", el: "rect", a: { x: 26, y: 78, width: 20, height: 108, rx: 10 } },
  { part: "arms", el: "rect", a: { x: 114, y: 78, width: 20, height: 108, rx: 10 } },
  { part: "legs", el: "rect", a: { x: 56, y: 184, width: 22, height: 108, rx: 10 } },
  { part: "legs", el: "rect", a: { x: 82, y: 184, width: 22, height: 108, rx: 10 } },
];

export default function BodyMap({ draft, onPick }: { draft: string; onPick: (word: string) => void }) {
  const { t, currentLanguage } = useLanguage();
  const [side, setSide] = useState<"front" | "back">("front");
  const words = WORDS[currentLanguage];
  const picked = (p: Part) => draft.includes(words[p]);
  const shapes = side === "front" ? FRONT : BACK;
  const pick = (p: Part) => {
    if (!picked(p)) onPick(words[p]);
  };
  const chips: Part[] = side === "front" ? ["head", "eyes", "ears", "throat", "chest", "stomach", "arms", "legs", "skin", "whole"] : ["head", "neck", "back", "arms", "legs", "skin", "whole"];

  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-subtle">{t.bodyMapTitle}</p>
        <div role="radiogroup" className="flex rounded-lg bg-surface-2 p-0.5 border border-line">
          {(["front", "back"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={side === s}
              onClick={() => setSide(s)}
              className={cx("px-3 h-8 rounded-md text-xs cursor-pointer", side === s ? "bg-surface text-fg font-medium shadow-card" : "text-muted")}
            >
              {s === "front" ? t.bodyMapFront : t.bodyMapBack}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-4 items-start">
        <svg viewBox="0 0 160 300" className="w-28 sm:w-32 shrink-0" aria-hidden>
          {shapes.map((s, i) => {
            const on = picked(s.part);
            const props = {
              ...s.a,
              onClick: () => pick(s.part),
              className: cx("cursor-pointer transition-colors stroke-[1.5]", on ? "fill-primary/60 stroke-primary" : "fill-surface-3 stroke-line-strong hover:fill-primary/25"),
            };
            if (s.el === "circle") return <circle key={i} {...props} />;
            if (s.el === "ellipse") return <ellipse key={i} {...props} />;
            return <rect key={i} {...props} />;
          })}
        </svg>
        <div className="flex flex-wrap gap-1.5">
          {chips.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={picked(p)}
              onClick={() => pick(p)}
              className={cx(
                "min-h-9 px-3 rounded-full border text-sm transition-colors cursor-pointer",
                picked(p) ? "bg-primary/15 border-primary/50 text-fg" : "border-line text-fg hover:bg-surface-2"
              )}
            >
              {t[LABEL[p]]}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
