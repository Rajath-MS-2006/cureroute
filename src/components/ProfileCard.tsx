"use client";

import { useState } from "react";
import { ChevronDown, UserRound } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { hasProfile, parseTemperature, type AgeGroup, type Condition, type Profile } from "@/lib/risk";
import { cx } from "@/components/ui";

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cx(
        "min-h-9 px-3 rounded-full border text-sm transition-colors cursor-pointer",
        on ? "bg-primary text-primary-fg border-primary" : "border-line text-fg hover:bg-surface-2"
      )}
    >
      {children}
    </button>
  );
}

/** Optional details that let the client-side risk rules raise urgency. */
export default function ProfileCard({ profile, onChange }: { profile: Profile; onChange: (p: Profile) => void }) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(hasProfile(profile));
  const [temp, setTemp] = useState(profile.tempC != null ? String(profile.tempC) : "");

  const ages: [AgeGroup, string][] = [
    ["infant", t.ageInfant],
    ["child", t.ageChild],
    ["adult", t.ageAdult],
    ["elderly", t.ageElderly],
  ];
  const conds: [Condition, string][] = [
    ["diabetes", t.condDiabetes],
    ["heart", t.condHeart],
    ["asthma", t.condAsthma],
    ["kidney", t.condKidney],
    ["immuno", t.condImmuno],
  ];
  const tempC = parseTemperature(temp);

  return (
    <div className="rounded-2xl border border-line bg-surface">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="w-full flex items-center gap-3 px-4 min-h-12 text-left cursor-pointer"
      >
        <UserRound className="w-4 h-4 text-primary shrink-0" aria-hidden />
        <span className="flex-1 text-sm font-medium text-fg">{t.aboutTitle}</span>
        {hasProfile(profile) && <span className="w-2 h-2 rounded-full bg-primary" aria-hidden />}
        <ChevronDown className={cx("w-4 h-4 text-subtle transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="px-4 pb-4 space-y-4 animate-fade-in">
          <p className="text-xs text-subtle">{t.aboutHint}</p>

          <fieldset>
            <legend className="text-xs font-semibold uppercase tracking-wider text-subtle mb-2">{t.ageLabel}</legend>
            <div className="flex flex-wrap gap-2">
              {ages.map(([a, label]) => (
                <Chip key={a} on={profile.age === a} onClick={() => onChange({ ...profile, age: profile.age === a ? undefined : a, pregnant: a === "adult" ? profile.pregnant : false })}>
                  {label}
                </Chip>
              ))}
              {(profile.age === "adult" || !profile.age) && (
                <Chip on={!!profile.pregnant} onClick={() => onChange({ ...profile, pregnant: !profile.pregnant })}>
                  {t.pregnantLabel}
                </Chip>
              )}
            </div>
          </fieldset>

          <div>
            <label htmlFor="temp-input" className="block text-xs font-semibold uppercase tracking-wider text-subtle mb-2">
              {t.tempLabel}
            </label>
            <div className="flex items-center gap-3">
              <input
                id="temp-input"
                inputMode="decimal"
                value={temp}
                onChange={(e) => {
                  setTemp(e.target.value);
                  onChange({ ...profile, tempC: parseTemperature(e.target.value) });
                }}
                placeholder={t.tempPlaceholder}
                className="h-11 w-44 rounded-xl border border-line bg-surface-2 px-3 text-base text-fg placeholder:text-subtle focus:outline-none focus:border-primary"
              />
              {tempC != null && (
                <span className={cx("text-sm font-semibold tabular-nums", tempC >= 39 || tempC < 35 ? "text-danger" : tempC >= 38 ? "text-warning" : "text-success")}>
                  {tempC.toFixed(1)} °C
                </span>
              )}
            </div>
          </div>

          <fieldset>
            <legend className="text-xs font-semibold uppercase tracking-wider text-subtle mb-2">{t.conditionsLabel}</legend>
            <div className="flex flex-wrap gap-2">
              {conds.map(([c, label]) => (
                <Chip
                  key={c}
                  on={profile.conditions.includes(c)}
                  onClick={() =>
                    onChange({
                      ...profile,
                      conditions: profile.conditions.includes(c) ? profile.conditions.filter((x) => x !== c) : [...profile.conditions, c],
                    })
                  }
                >
                  {label}
                </Chip>
              ))}
            </div>
          </fieldset>
        </div>
      )}
    </div>
  );
}
