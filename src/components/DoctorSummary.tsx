"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import QRCode from "qrcode";
import { createPortal } from "react-dom";
import { Printer, X } from "lucide-react";
import { LANGUAGE_MAP, useLanguage, fmt } from "@/context/LanguageContext";
import { en } from "@/i18n/en";
import { moreEn } from "@/i18n/more";
import type { UIStrings } from "@/i18n/en";
import type { TriageResult } from "@/types";
import { cleanSlot, parseReport, stripMarkdown } from "@/lib/assessment";
import { assessRisk, finalUrgency } from "@/lib/risk";
import { urgencyLabel } from "@/components/ResultsPanel";
import { Button, cx } from "@/components/ui";

const EN = { ...en, ...moreEn } as UIStrings;

/** One-page, printable summary for a clinician, with a QR code holding the same facts as text. */
export default function DoctorSummary({ result, onClose }: { result: TriageResult; onClose: () => void }) {
  const { t, currentLanguage } = useLanguage();
  const [lang, setLang] = useState<"en" | "ui">("en");
  const [qr, setQr] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const T = lang === "en" ? EN : t;
  const locale = lang === "en" ? "en-IN" : LANGUAGE_MAP[currentLanguage].locale;

  const urgency = finalUrgency(result);
  const { alerts } = assessRisk(result, result.profile, result.inputs ?? []);
  const slot = (k: "symptoms" | "duration" | "severity") =>
    cleanSlot(lang === "en" ? result.slots[k] : result.slotsDisplay?.[k] ?? result.slots[k]);
  const report = useMemo(() => {
    const md = lang === "en" && result.englishText ? result.englishText : result.message;
    return parseReport(md);
  }, [lang, result.englishText, result.message]);
  const selfCare = result.status === "complete" ? (report.sections[1]?.items ?? []).map(stripMarkdown) : [];

  const p = result.profile;
  const profileBits = p
    ? [
        p.age && T[({ infant: "ageInfant", child: "ageChild", adult: "ageAdult", elderly: "ageElderly" } as const)[p.age]],
        p.pregnant && T.pregnantLabel,
        p.tempC != null && `${p.tempC.toFixed(1)} °C`,
        ...p.conditions.map((c) => T[({ diabetes: "condDiabetes", heart: "condHeart", asthma: "condAsthma", kidney: "condKidney", immuno: "condImmuno" } as const)[c]]),
      ].filter(Boolean) as string[]
    : [];
  const date = new Date(result.createdAt).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" });

  const rows: [string, string][] = [
    [T.symptomsLabel, slot("symptoms") ?? T.notGiven],
    [T.durationLabel, slot("duration") ?? T.notGiven],
    [T.severityLabel, slot("severity") ?? T.notGiven],
    ...(profileBits.length ? ([[T.profileLabel, profileBits.join(", ")]] as [string, string][]) : []),
    ...(result.redFlags.length ? ([[T.redFlagsLabel, result.redFlags.join(", ")]] as [string, string][]) : []),
    ...(result.allergies.length ? ([[T.allergiesLabel, result.allergies.join(", ")]] as [string, string][]) : []),
    [T.urgencyHeading, urgencyLabel(T, urgency)],
  ];

  // QR: the key facts as plain text (fits comfortably in a QR code, readable offline).
  const qrText = useMemo(
    () =>
      [`CureRoute · ${T.doctorSummaryTitle}`, date, ...rows.map(([k, v]) => `${k}: ${v}`), ...alerts.map((a) => `! ${T[a.key]}`), T.doctorSummaryNote].join("\n"),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lang, result.createdAt]
  );
  useEffect(() => {
    QRCode.toDataURL(qrText, { errorCorrectionLevel: "L", margin: 1, width: 220 })
      .then(setQr)
      .catch(() => setQr(null)); // too long for a QR code: the printed page still has everything
  }, [qrText]);

  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const print = () => {
    document.documentElement.classList.add("print-doctor");
    const done = () => {
      document.documentElement.classList.remove("print-doctor");
      window.removeEventListener("afterprint", done);
    };
    window.addEventListener("afterprint", done);
    window.print();
  };

  // Portal to <body>: an ancestor's animation transform would otherwise trap position:fixed.
  return createPortal(
    <div className="fixed inset-0 z-50 flex justify-center p-3 sm:p-6 overflow-y-auto">
      <div className="fixed inset-0 bg-black/50 no-print" onClick={onClose} aria-hidden />
      <div
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-labelledby="doctor-summary-title"
        className="relative my-auto w-full max-w-2xl rounded-2xl bg-surface border border-line shadow-pop outline-none animate-pop-in"
      >
        <div className="flex flex-wrap items-center gap-2 px-4 py-3 border-b border-line no-print">
          <span className="text-sm text-muted">{T === EN ? EN.summaryLanguage : t.summaryLanguage}:</span>
          {(currentLanguage === "en" ? (["en"] as const) : (["en", "ui"] as const)).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={lang === l}
              onClick={() => setLang(l)}
              className={cx("h-8 px-3 rounded-full text-sm border cursor-pointer", lang === l ? "bg-primary text-primary-fg border-primary" : "border-line text-fg")}
            >
              {l === "en" ? "English" : LANGUAGE_MAP[currentLanguage].nativeLabel}
            </button>
          ))}
          <span className="flex-1" />
          <Button size="sm" variant="primary" onClick={print}>
            <Printer className="w-4 h-4" aria-hidden />
            {t.printOrPdf}
          </Button>
          <Button size="icon-sm" variant="ghost" onClick={onClose} aria-label={t.close}>
            <X className="w-5 h-5" aria-hidden />
          </Button>
        </div>

        {/* The printable sheet */}
        <div id="doctor-summary" className="p-5 sm:p-7 text-fg" lang={lang === "en" ? "en" : currentLanguage}>
          <div className="flex items-start gap-4">
            <div className="flex-1 min-w-0">
              <p className="text-xs uppercase tracking-wider text-subtle">CureRoute</p>
              <h2 id="doctor-summary-title" className="text-xl font-bold">
                {T.doctorSummaryTitle}
              </h2>
              <p className="text-sm text-muted">{date}</p>
            </div>
            {qr && (
              <figure className="shrink-0 text-center">
                {/* eslint-disable-next-line @next/next/no-img-element -- generated data: URL */}
                <img src={qr} alt={T.scanToRead} className="w-28 h-28 rounded-lg border border-line bg-white p-1" />
                <figcaption className="mt-1 w-28 text-[10px] leading-tight text-subtle">{T.scanToRead}</figcaption>
              </figure>
            )}
          </div>

          <dl className="mt-5 divide-y divide-line border-y border-line text-sm">
            {rows.map(([k, v]) => (
              <div key={k} className="flex gap-4 py-2">
                <dt className="w-40 shrink-0 text-muted">{k}</dt>
                <dd className="min-w-0 font-medium break-words">{v}</dd>
              </div>
            ))}
          </dl>

          {alerts.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-semibold">{T.alertsTitle}</p>
              <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
                {alerts.map((a) => (
                  <li key={a.key}>{T[a.key]}</li>
                ))}
              </ul>
            </div>
          )}

          {selfCare.length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-semibold">{T.selfCareGiven}</p>
              <ul className="mt-1 list-disc pl-5 text-sm space-y-1">
                {selfCare.map((s, i) => (
                  <li key={i}>{s}</li>
                ))}
              </ul>
            </div>
          )}

          {(result.inputs ?? []).length > 0 && (
            <div className="mt-4">
              <p className="text-sm font-semibold">{fmt(T.summaryTitle, {})}</p>
              <p className="mt-1 text-sm text-muted whitespace-pre-wrap">“{(result.inputs ?? []).join(" · ")}”</p>
            </div>
          )}

          <p className="mt-6 text-xs text-subtle">{T.doctorSummaryNote}</p>
        </div>
      </div>
    </div>,
    document.body
  );
}
