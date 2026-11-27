"use client";

import { Lock, Phone, ShieldAlert, Siren } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import { Card } from "@/components/ui";

/** Always-available emergency guidance (sidebar on desktop, below the input on mobile). */
export function EmergencySigns() {
  const { t } = useLanguage();
  return (
    <Card as="aside" className="p-4 sm:p-5 border-danger/30" aria-labelledby="warning-signs-title">
      <h2 id="warning-signs-title" className="flex items-center gap-2 text-sm font-semibold text-danger">
        <Siren className="w-4 h-4" aria-hidden />
        {t.warningSignsTitle}
      </h2>
      <ul className="mt-3 space-y-1.5 text-sm text-fg">
        {t.warningSigns.map((s) => (
          <li key={s} className="flex gap-2">
            <span className="mt-2 w-1.5 h-1.5 rounded-full bg-danger shrink-0" aria-hidden />
            {s}
          </li>
        ))}
      </ul>
      <div className="mt-4 grid grid-cols-2 gap-2">
        <a href="tel:112" className="inline-flex items-center justify-center gap-1.5 h-11 rounded-xl bg-danger-solid text-white text-sm font-semibold hover:brightness-110">
          <Phone className="w-4 h-4" aria-hidden />
          112
        </a>
        <a href="tel:108" className="inline-flex items-center justify-center gap-1.5 h-11 rounded-xl border border-danger/40 text-danger text-sm font-semibold hover:bg-danger/10">
          <Phone className="w-4 h-4" aria-hidden />
          108
        </a>
      </div>
      <p className="mt-4 text-xs font-semibold uppercase tracking-wider text-subtle">{t.helplinesTitle}</p>
      <div className="mt-2 grid gap-1.5 text-sm">
        <a href="tel:108" className="flex items-center gap-2 text-fg hover:text-primary">
          <Phone className="w-3.5 h-3.5 text-danger" aria-hidden />
          {t.helpline108}
        </a>
        <a href="tel:104" className="flex items-center gap-2 text-fg hover:text-primary">
          <Phone className="w-3.5 h-3.5 text-primary" aria-hidden />
          {t.helpline104Desc}
        </a>
      </div>
    </Card>
  );
}

export function HowItWorks() {
  const { t } = useLanguage();
  return (
    <Card as="aside" className="p-4 sm:p-5" aria-labelledby="how-title">
      <h2 id="how-title" className="text-sm font-semibold text-fg">
        {t.howTitle}
      </h2>
      <ol className="mt-3 space-y-3">
        {t.howSteps.map((s, i) => (
          <li key={s} className="flex gap-3 text-sm text-muted">
            <span className="w-6 h-6 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center justify-center shrink-0">{i + 1}</span>
            <span className="pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
    </Card>
  );
}

export function PrivacyNote() {
  const { t } = useLanguage();
  return (
    <Card as="aside" className="p-4 sm:p-5" aria-labelledby="privacy-title">
      <h2 id="privacy-title" className="flex items-center gap-2 text-sm font-semibold text-fg">
        <Lock className="w-4 h-4 text-primary" aria-hidden />
        {t.privacyTitle}
      </h2>
      <p className="mt-2 text-sm text-muted leading-relaxed">{t.privacyText}</p>
    </Card>
  );
}

export function Disclaimer() {
  const { t } = useLanguage();
  return (
    <div className="flex items-start gap-2.5 rounded-xl border border-warning/30 bg-warning/8 px-3.5 py-3 text-xs sm:text-sm text-muted">
      <ShieldAlert className="w-4 h-4 text-warning shrink-0 mt-0.5" aria-hidden />
      <p>
        <strong className="text-fg font-semibold">{t.disclaimerTitle}:</strong> {t.disclaimerText}
      </p>
    </div>
  );
}
