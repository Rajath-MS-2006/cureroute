"use client";

import { Gauge, RotateCcw } from "lucide-react";
import { useId } from "react";
import { useLanguage } from "@/context/LanguageContext";
import { MAX_RATE, MIN_RATE, useSpeaker } from "@/lib/speaker";
import { cx } from "@/components/ui";

/** Draggable read-aloud speed (0.5x - 2x). Shared by every speaker button and saved on this device. */
export default function SpeedControl({ className }: { className?: string }) {
  const { t } = useLanguage();
  const { rate, setRate } = useSpeaker();
  const id = useId();
  const label = `${rate.toFixed(2).replace(/0$/, "")}×`;
  const pct = ((rate - MIN_RATE) / (MAX_RATE - MIN_RATE)) * 100;

  return (
    <div className={cx("inline-flex items-center gap-2 h-11 rounded-xl border border-line bg-surface px-3", className)}>
      <Gauge className="w-4 h-4 text-muted shrink-0" aria-hidden />
      <label htmlFor={id} className="text-sm text-muted whitespace-nowrap">
        {t.speechSpeed}
      </label>
      <input
        id={id}
        type="range"
        min={MIN_RATE}
        max={MAX_RATE}
        step={0.05}
        value={rate}
        onChange={(e) => setRate(Number(e.target.value))}
        aria-valuetext={label}
        className="speed-slider w-24 sm:w-28 cursor-pointer"
        style={{ ["--fill" as string]: `${pct}%` }}
      />
      <span className="w-11 text-right text-sm font-semibold tabular-nums text-fg">{label}</span>
      {rate !== 1 && (
        <button
          type="button"
          onClick={() => setRate(1)}
          aria-label={`${t.speechSpeed}: 1×`}
          title="1×"
          className="-mr-1 h-7 w-7 inline-flex items-center justify-center rounded-md text-subtle hover:text-fg hover:bg-surface-2 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}
