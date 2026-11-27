"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2, RotateCcw, RotateCw } from "lucide-react";
import { useLanguage, type LanguageCode } from "@/context/LanguageContext";
import { useTheme } from "@/context/ThemeContext";
import type { MoreStrings } from "@/i18n/more";
import type { Body3DColors, SpinControl } from "@/components/Body3D";
import { cx } from "@/components/ui";

export type BodyPart = "head" | "eyes" | "ears" | "throat" | "neck" | "chest" | "stomach" | "arms" | "legs" | "back" | "skin" | "whole";
type Part = BodyPart;

// three.js is only downloaded when the body map is actually shown.
const Body3D = dynamic(() => import("@/components/Body3D"), {
  ssr: false,
  loading: () => (
    <div className="h-full w-full flex items-center justify-center">
      <Loader2 className="w-6 h-6 animate-spin text-primary" aria-hidden />
    </div>
  ),
});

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

/** 2D fallback shapes (devices without WebGL), roughly a standing figure in a 160x300 box. */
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

function webglAvailable(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

function cssVar(name: string, fallback: string): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export default function BodyMap({ draft, onPick }: { draft: string; onPick: (word: string) => void }) {
  const { t, currentLanguage } = useLanguage();
  const { resolved } = useTheme();
  const [side, setSide] = useState<"front" | "back">("front");
  const [hovered, setHovered] = useState<Part | null>(null);
  const [use3d] = useState(webglAvailable);
  const words = WORDS[currentLanguage];
  const picked = useCallback((p: Part) => draft.includes(words[p]), [draft, words]);
  const pick = (p: Part) => {
    if (!picked(p)) onPick(words[p]);
  };
  const chips: Part[] =
    side === "front"
      ? ["head", "eyes", "ears", "throat", "chest", "stomach", "arms", "legs", "skin", "whole"]
      : ["head", "neck", "back", "arms", "legs", "skin", "whole"];

  // Shared rotation state, changed by drag / buttons and read every frame by the 3D figure.
  const spinRef = useRef<SpinControl>({ angle: 0, velocity: 0, target: null, dragging: false });
  const drag = useRef<{ x: number; t: number } | null>(null);

  const colors = useMemo<Body3DColors>(
    () => ({
      // A mid-tone that stands out against the card in both themes.
      base: resolved === "dark" ? cssVar("--subtle", "#8597ad") : cssVar("--line-strong", "#b9c8d6"),
      hover: cssVar("--accent", "#38bdf8"),
      picked: cssVar("--primary", "#14b8a6"),
      shadow: resolved === "dark" ? "#000000" : "#64748b",
    }),
    [resolved] // recompute when the theme changes
  );

  const turnTo = (f: "front" | "back") => {
    const spin = spinRef.current;
    spin.velocity = 0;
    spin.target = f === "front" ? 0 : Math.PI;
    setSide(f);
  };
  const nudge = (dir: 1 | -1) => {
    const spin = spinRef.current;
    spin.velocity = 0;
    spin.target = (spin.target ?? spin.angle) + dir * (Math.PI / 4);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    const spin = spinRef.current;
    drag.current = { x: e.clientX, t: performance.now() };
    spin.dragging = true;
    spin.target = null;
    spin.velocity = 0;
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const spin = spinRef.current;
    const now = performance.now();
    const da = (e.clientX - drag.current.x) * 0.012;
    spin.angle += da;
    // Gentle glide after a flick: capped so a fast swipe can't send it spinning.
    spin.velocity = Math.max(-6, Math.min(6, da / (Math.max(8, now - drag.current.t) / 1000)));
    drag.current = { x: e.clientX, t: now };
  };
  const endDrag = useCallback(() => {
    // Held still before letting go: no glide.
    if (drag.current && performance.now() - drag.current.t > 80) spinRef.current.velocity = 0;
    drag.current = null;
    spinRef.current.dragging = false;
  }, []);
  useEffect(() => endDrag, [endDrag]);

  return (
    <div className="rounded-2xl border border-line bg-surface p-4">
      <div className="flex items-center justify-between gap-2 mb-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-subtle">{t.bodyMapTitle}</p>
        <div role="radiogroup" aria-label={t.bodyMapTitle} className="flex rounded-lg bg-surface-2 p-0.5 border border-line shrink-0">
          {(["front", "back"] as const).map((s) => (
            <button
              key={s}
              type="button"
              role="radio"
              aria-checked={side === s}
              onClick={() => (use3d ? turnTo(s) : setSide(s))}
              className={cx("px-3 h-8 rounded-md text-xs cursor-pointer", side === s ? "bg-surface text-fg font-medium shadow-card" : "text-muted")}
            >
              {s === "front" ? t.bodyMapFront : t.bodyMapBack}
            </button>
          ))}
        </div>
      </div>
      <div className="flex gap-4 items-start">
        {use3d ? (
          <div className="shrink-0 w-32 sm:w-36">
            <div
              className="relative h-60 sm:h-64 w-full rounded-xl bg-surface-2/60 border border-line touch-pan-y select-none cursor-grab active:cursor-grabbing"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endDrag}
              onPointerCancel={endDrag}
              onPointerLeave={endDrag}
              aria-hidden
            >
              <Body3D spin={spinRef} isPicked={picked} onPick={pick} onHover={setHovered} onFacing={setSide} colors={colors} />
              <span
                className={cx(
                  "pointer-events-none absolute left-1/2 -translate-x-1/2 bottom-1.5 max-w-[95%] truncate rounded-full px-2 py-0.5 text-[11px] font-medium transition-opacity",
                  "bg-surface/90 text-fg border border-line",
                  hovered ? "opacity-100" : "opacity-0"
                )}
              >
                {hovered ? t[LABEL[hovered]] : ""}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={() => nudge(-1)}
                aria-label={t.bodyMapRotateLeft}
                title={t.bodyMapRotateLeft}
                className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg text-muted hover:text-fg hover:bg-surface-2 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" aria-hidden />
              </button>
              <span className="text-[10px] text-subtle text-center leading-tight">{t.bodyMapDrag}</span>
              <button
                type="button"
                onClick={() => nudge(1)}
                aria-label={t.bodyMapRotateRight}
                title={t.bodyMapRotateRight}
                className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-lg text-muted hover:text-fg hover:bg-surface-2 cursor-pointer"
              >
                <RotateCw className="w-4 h-4" aria-hidden />
              </button>
            </div>
          </div>
        ) : (
          <FlatFigure side={side} picked={picked} pick={pick} />
        )}
        <div className="flex flex-wrap gap-1.5">
          {chips.map((p) => (
            <button
              key={p}
              type="button"
              aria-pressed={picked(p)}
              onClick={() => pick(p)}
              onMouseEnter={() => setHovered(p)}
              onMouseLeave={() => setHovered(null)}
              className={cx(
                "min-h-9 px-3 rounded-full border text-sm whitespace-nowrap transition-colors cursor-pointer",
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

/** 2D fallback for devices without WebGL. */
function FlatFigure({ side, picked, pick }: { side: "front" | "back"; picked: (p: Part) => boolean; pick: (p: Part) => void }) {
  const shapes = side === "front" ? FRONT : BACK;
  return (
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
  );
}
