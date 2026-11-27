"use client";

import { useEffect, useMemo, useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  BellRing,
  ExternalLink,
  History,
  QrCode,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  HeartPulse,
  Languages,
  Leaf,
  ListChecks,
  Loader2,
  MapPin,
  Phone,
  Printer,
  RotateCcw,
  Stethoscope,
  Volume2,
  VolumeX,
} from "lucide-react";
import { LANGUAGE_MAP, fmt, useLanguage, type LanguageCode } from "@/context/LanguageContext";
import type { UIStrings } from "@/i18n/en";
import type { TriageResult, Urgency } from "@/types";
import type { UiError } from "@/lib/errors";
import { cleanSlot, parseReport, severityWasUnspecified, stripMarkdown, urgencyOf, type ParsedReport } from "@/lib/assessment";
import { assessRisk, compareChecks, finalUrgency, sharesSymptoms, type Trend } from "@/lib/risk";
import { historyEnabled, loadHistory } from "@/lib/history";
import DoctorSummary from "@/components/DoctorSummary";
import { Button, Card, ErrorAlert, RichText, SectionTitle, cx } from "@/components/ui";
import { speakable, stopSpeaking, useSpeaker, type SpeechSegment } from "@/lib/speaker";
import SpeedControl from "@/components/SpeedControl";

const LEVEL = {
  emergency: { icon: AlertOctagon, tone: "danger", ring: "border-danger/50", soft: "bg-danger/10", text: "text-danger", dot: "bg-danger" },
  urgent: { icon: AlertTriangle, tone: "warning", ring: "border-warning/50", soft: "bg-warning/10", text: "text-warning", dot: "bg-warning" },
  routine: { icon: Stethoscope, tone: "info", ring: "border-accent/40", soft: "bg-accent/10", text: "text-accent", dot: "bg-accent" },
  selfcare: { icon: CheckCircle2, tone: "success", ring: "border-success/40", soft: "bg-success/10", text: "text-success", dot: "bg-success" },
} as const;

/** Calendar reminder for tomorrow 9:00 local time (.ics works with phone and desktop calendars). */
function downloadReminder(title: string, body: string) {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(9, 0, 0, 0);
  const stamp = (x: Date) => x.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const end = new Date(d.getTime() + 15 * 60_000);
  const url = typeof window !== "undefined" ? window.location.origin : "";
  const esc = (v: string) => v.replace(/[\\;,]/g, (c) => `\\${c}`);
  const ics = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//CureRoute//Reminder//EN", "BEGIN:VEVENT",
    `UID:${Date.now()}@cureroute`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(d)}`, `DTEND:${stamp(end)}`,
    `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(`${body} ${url}`)}`, `URL:${url}`,
    "BEGIN:VALARM", "TRIGGER:PT0M", "ACTION:DISPLAY", `DESCRIPTION:${esc(title)}`, "END:VALARM",
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  const blob = new Blob([ics], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = "cureroute-reminder.ics";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function urgencyLabel(t: UIStrings, u: Urgency) {
  return { emergency: t.urgEmergency, urgent: t.urgUrgent, routine: t.urgRoutine, selfcare: t.urgSelfcare }[u];
}

function nextSteps(t: UIStrings, u: Urgency) {
  return { emergency: t.nextEmergency, urgent: t.nextUrgent, routine: t.nextRoutine, selfcare: t.nextSelfcare }[u];
}

/** A slot value in the person's language when the backend supplied one, else as recorded. */
function shown(r: TriageResult, k: "symptoms" | "duration" | "severity"): string | null {
  return cleanSlot(r.slotsDisplay?.[k] ?? r.slots[k]);
}

function reasons(t: UIStrings, r: TriageResult): string[] {
  const out: string[] = [];
  if (r.status === "emergency") {
    out.push(r.redFlags.length ? fmt(t.reasonRedFlags, { x: r.redFlags.join(", ") }) : t.urgEmergencyDesc);
    return out;
  }
  const sev = shown(r, "severity");
  out.push(sev ? fmt(t.reasonSeverity, { x: sev }) : severityWasUnspecified(r) ? t.reasonUnspecified : "");
  const dur = shown(r, "duration");
  if (dur) out.push(fmt(t.reasonDuration, { x: dur }));
  return out.filter(Boolean);
}

/** Plain-text summary for copy / download. */
export function summaryText(t: UIStrings, r: TriageResult, report: ParsedReport, locale: string): string {
  const u = finalUrgency(r);
  const lines = [
    `CureRoute — ${t.resultTitle}`,
    new Date(r.createdAt).toLocaleString(locale),
    "",
    `${urgencyLabel(t, u)}`,
    ...reasons(t, r).map((x) => `• ${x}`),
    "",
    `${t.summaryTitle}:`,
    `• ${t.symptomsLabel}: ${shown(r, "symptoms") ?? t.notGiven}`,
    `• ${t.durationLabel}: ${shown(r, "duration") ?? t.notGiven}`,
    `• ${t.severityLabel}: ${shown(r, "severity") ?? t.notGiven}`,
    "",
    `${t.nextStepsTitle}:`,
    ...nextSteps(t, u).map((x) => `• ${x}`),
  ];
  for (const s of report.sections) {
    lines.push("");
    if (s.heading) lines.push(`${stripMarkdown(s.heading)}:`);
    s.paragraphs.forEach((p) => lines.push(stripMarkdown(p)));
    s.items.forEach((i) => lines.push(`• ${stripMarkdown(i)}`));
  }
  lines.push("", report.disclaimer ? stripMarkdown(report.disclaimer) : t.disclaimerText);
  return lines.join("\n");
}

interface ResultsPanelProps {
  result: TriageResult;
  onFindCare?: () => void;
  onCheckAnother?: () => void;
  rerendering?: boolean;
  notice?: UiError | null;
  onDismissNotice?: () => void;
  readOnly?: boolean;
  /** The backend offers POST /api/speak (neural voices per language). */
  serverSpeech?: boolean;
}

export default function ResultsPanel({ result, onFindCare, onCheckAnother, rerendering, notice, onDismissNotice, readOnly, serverSpeech = false }: ResultsPanelProps) {
  const { t, getLocale, currentLanguage } = useLanguage();
  const report = useMemo(() => parseReport(result.message), [result.message]);
  const englishReport = useMemo(() => (result.englishText ? parseReport(result.englishText) : null), [result.englishText]);
  const baseUrgency = urgencyOf(result);
  const urgency = finalUrgency(result);
  const raised = urgency !== baseUrgency;
  const { alerts } = useMemo(() => assessRisk(result, result.profile, result.inputs ?? []), [result]);
  const level = LEVEL[urgency];
  const [showDoctor, setShowDoctor] = useState(false);
  // Compare with the most recent earlier check of overlapping symptoms (last 14 days, history must be on).
  const compare = useMemo(() => {
    if (readOnly || !historyEnabled()) return null;
    const prev = loadHistory().find(
      (e) => e.result.createdAt < result.createdAt && result.createdAt - e.result.createdAt < 14 * 864e5 && sharesSymptoms(e.result, result)
    );
    return prev ? { prev: prev.result, trend: compareChecks(prev.result, result) as Trend } : null;
  }, [readOnly, result]);
  const LevelIcon = level.icon;
  const [copied, setCopied] = useState(false);
  const speaker = useSpeaker();
  const speakId = `result-${result.createdAt}`;
  const speaking = speaker.playingId === speakId;
  const responseLang: LanguageCode = result.responseLanguage in LANGUAGE_MAP ? (result.responseLanguage as LanguageCode) : "en";
  useEffect(() => () => stopSpeaking(), [result.message]);

  const [assessment, remedies, doctor] = result.status === "complete" ? [report.sections[0], report.sections[1], report.sections[2]] : [undefined, undefined, undefined];
  const emergencyBody = result.status === "emergency" ? report.sections.flatMap((s) => s.paragraphs) : [];

  const text = () => summaryText(t, result, report, getLocale());

  /** Read aloud: our guidance in the UI language, the backend's report in its own language. */
  const readAloud = () => {
    const level = finalUrgency(result);
    const guidance = [
      level === "emergency" ? `${t.emergencyTitle}. ${t.emergencyLead}` : urgencyLabel(t, level),
      level === "emergency" ? "" : { urgent: t.urgUrgentDesc, routine: t.urgRoutineDesc, selfcare: t.urgSelfcareDesc }[level],
      ...alerts.map((a) => t[a.key]),
      ...nextSteps(t, level),
      ...(level === "emergency" ? [] : reasons(t, result)),
    ].filter(Boolean);
    // Read the content only: section headings ("Assessment", ...) and the
    // "MEDICAL DISCLAIMER:" label are for the eyes, not the ears.
    const body = [
      ...report.sections.flatMap((s, i) =>
        // Keep only the "When to see a doctor" heading (3rd section): its items are
        // "If ..." clauses that don't make sense spoken without it.
        result.status === "complete" && i === 2 && s.heading && s.items.length
          ? [`${s.heading}: ${s.items.join("; ")}`]
          : [...s.paragraphs, ...s.items]
      ),
      (report.disclaimer ?? "").replace(/^[^:]{1,40}:\s*/, ""),
    ].filter(Boolean);
    const segments: SpeechSegment[] = [
      { lang: currentLanguage, text: speakable(guidance.join("\n")) },
      { lang: responseLang, text: speakable(body.join("\n")), audioUrl: result.audioUrl },
    ];
    // Merge when both are in the same language (and the second isn't pre-made audio).
    const merged = segments[0].lang === segments[1].lang && !segments[1].audioUrl
      ? [{ lang: currentLanguage, text: `${segments[0].text} ${segments[1].text}` }]
      : segments;
    void speaker.speak(speakId, merged, serverSpeech);
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked — nothing to do */
    }
  };
  const download = () => {
    const blob = new Blob([text()], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cureroute-assessment-${new Date(result.createdAt).toISOString().slice(0, 10)}.txt`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <section aria-labelledby="result-heading" className="space-y-4 animate-fade-in" lang={result.responseLanguage}>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 id="result-heading" className="text-xl sm:text-2xl font-bold tracking-tight text-fg">
            {t.resultTitle}
          </h2>
          <p className="text-sm text-muted">{t.aiAssessment}</p>
        </div>
        {rerendering && (
          <p className="flex items-center gap-2 text-sm text-muted" role="status">
            <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden />
            {t.translating}
          </p>
        )}
      </div>

      {notice && <ErrorAlert error={notice} tone="warning" onDismiss={onDismissNotice} />}

      {/* Urgency — always first, never outranked by remedies */}
      <Card className={cx("overflow-hidden border-2", level.ring)} role={urgency === "emergency" ? "alert" : undefined}>
        <div className={cx("px-4 sm:px-6 py-4 sm:py-5 flex items-start gap-3 sm:gap-4", level.soft)}>
          <span className={cx("w-11 h-11 sm:w-12 sm:h-12 rounded-xl flex items-center justify-center shrink-0 bg-surface border", level.ring, level.text)}>
            <LevelIcon className="w-6 h-6" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className={cx("text-lg sm:text-xl font-bold leading-snug", urgency === "emergency" ? "text-danger" : "text-fg")}>
              {urgency === "emergency" ? t.emergencyTitle : urgencyLabel(t, urgency)}
            </p>
            <p className="mt-1 text-sm sm:text-[15px] text-muted">
              {urgency === "emergency"
                ? t.emergencyLead
                : raised
                  ? t.riskRaised
                  : { urgent: t.urgUrgentDesc, routine: t.urgRoutineDesc, selfcare: t.urgSelfcareDesc }[urgency]}
            </p>
          </div>
        </div>

        {urgency === "emergency" && (
          <div className="px-4 sm:px-6 pt-4 grid gap-2 sm:grid-cols-2">
            <a href="tel:112" className="inline-flex items-center justify-center gap-2 h-14 rounded-xl bg-danger-solid text-white text-lg font-bold hover:brightness-110">
              <Phone className="w-5 h-5" aria-hidden />
              {t.call112}
            </a>
            <a href="tel:108" className="inline-flex items-center justify-center gap-2 h-14 rounded-xl border-2 border-danger/50 text-danger text-base font-semibold hover:bg-danger/10">
              <Phone className="w-5 h-5" aria-hidden />
              {t.call108}
            </a>
          </div>
        )}

        <div className="px-4 sm:px-6 py-4 sm:py-5 grid gap-5 md:grid-cols-2">
          <div>
            <SectionTitle icon={<ListChecks className="w-4 h-4" />}>{t.nextStepsTitle}</SectionTitle>
            <ol className="mt-2.5 space-y-2">
              {nextSteps(t, urgency).map((s, i) => (
                <li key={i} className="flex gap-2.5 text-sm text-fg">
                  <span className={cx("w-5 h-5 rounded-full text-[11px] font-semibold flex items-center justify-center shrink-0 mt-px", level.soft, level.text)}>{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <SectionTitle icon={<HeartPulse className="w-4 h-4" />}>{t.whyTitle}</SectionTitle>
            <ul className="mt-2.5 space-y-1.5 text-sm text-muted">
              {reasons(t, result).map((r, i) => (
                <li key={i} className="flex gap-2">
                  <span className={cx("mt-2 w-1.5 h-1.5 rounded-full shrink-0", level.dot)} aria-hidden />
                  <span>{r}</span>
                </li>
              ))}
              {emergencyBody.map((p, i) => (
                <li key={`e${i}`} className="flex gap-2">
                  <span className="mt-2 w-1.5 h-1.5 rounded-full shrink-0 bg-danger" aria-hidden />
                  <span>
                    <RichText text={p} />
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      {alerts.length > 0 && (
        <Card className="p-4 sm:p-5 border-warning/40" role="alert">
          <SectionTitle icon={<AlertTriangle className="w-4 h-4" />}>{t.alertsTitle}</SectionTitle>
          <ul className="mt-3 space-y-2">
            {alerts.map((a) => (
              <li key={a.key} className={cx("flex gap-2.5 rounded-xl px-3 py-2.5 text-sm text-fg", a.level === "emergency" ? "bg-danger/10" : "bg-warning/10")}>
                <AlertOctagon className={cx("w-4 h-4 shrink-0 mt-0.5", a.level === "emergency" ? "text-danger" : "text-warning")} aria-hidden />
                <span>{t[a.key]}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {compare && (
        <Card className="p-4 sm:p-5">
          <SectionTitle icon={<History className="w-4 h-4" />}>{t.compareTitle}</SectionTitle>
          <p className={cx("mt-2 text-sm font-semibold", compare.trend === "better" ? "text-success" : compare.trend === "worse" ? "text-danger" : "text-fg")}>
            {{ better: t.compareBetter, same: t.compareSame, worse: t.compareWorse }[compare.trend]}
          </p>
          <div className="mt-3 grid grid-cols-2 gap-3 text-sm">
            {[
              { label: fmt(t.compareThen, { date: new Date(compare.prev.createdAt).toLocaleDateString(getLocale(), { dateStyle: "medium" }) }), r: compare.prev },
              { label: t.compareNow, r: result },
            ].map(({ label, r }) => (
              <div key={label} className="rounded-xl bg-surface-2/70 border border-line p-3">
                <p className="text-xs text-muted">{label}</p>
                <p className="mt-1 font-medium">{urgencyLabel(t, finalUrgency(r))}</p>
                <p className="text-xs text-muted mt-0.5">
                  {t.severityLabel}: {shown(r, "severity") ?? t.notGiven}
                </p>
              </div>
            ))}
          </div>
        </Card>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {/* What you told us */}
        <Card className="p-4 sm:p-5">
          <SectionTitle icon={<ClipboardCheck className="w-4 h-4" />}>{t.summaryTitle}</SectionTitle>
          <dl className="mt-3 divide-y divide-line text-sm">
            {(["symptoms", "duration", "severity"] as const).map((k) => {
              const v = shown(result, k);
              return (
                <div key={k} className="flex gap-3 py-2 first:pt-0 last:pb-0">
                  <dt className="w-24 shrink-0 text-muted">{{ symptoms: t.symptomsLabel, duration: t.durationLabel, severity: t.severityLabel }[k]}</dt>
                  <dd className={cx("min-w-0 break-words", v ? "text-fg font-medium" : "text-subtle italic")}>
                    {v ?? t.notGiven}
                  </dd>
                </div>
              );
            })}
          </dl>
          {result.allergies.length > 0 && (
            <p className="mt-3 text-xs text-warning">{fmt(t.allergiesConsidered, { x: result.allergies.join(", ") })}</p>
          )}
        </Card>

        {/* Assessment text from the model (complete results only) */}
        {assessment && (
          <Card className="p-4 sm:p-5">
            <SectionTitle icon={<Stethoscope className="w-4 h-4" />}>{assessment.heading || t.assessmentTitle}</SectionTitle>
            <div className="mt-3 space-y-2 text-sm leading-relaxed text-fg">
              {assessment.paragraphs.map((p, i) => (
                <p key={i} className={cx(i > 0 && "text-muted")}>
                  <RichText text={p} />
                </p>
              ))}
            </div>
          </Card>
        )}
      </div>

      {remedies && remedies.items.length > 0 && (
        <Card className="p-4 sm:p-5">
          <SectionTitle icon={<Leaf className="w-4 h-4" />}>{remedies.heading || t.remediesTitle}</SectionTitle>
          <p className="mt-1 text-xs text-subtle">{t.remediesNote}</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {remedies.items.map((r, i) => (
              <li key={i} className="flex gap-2.5 rounded-xl bg-surface-2/70 border border-line px-3 py-2.5 text-sm text-fg">
                <CheckCircle2 className="w-4 h-4 text-success shrink-0 mt-0.5" aria-hidden />
                <span>
                  <RichText text={r} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {doctor && doctor.items.length > 0 && (
        <Card className="p-4 sm:p-5">
          <SectionTitle icon={<AlertTriangle className="w-4 h-4" />}>{doctor.heading || t.doctorTitle}</SectionTitle>
          <ul className="mt-3 space-y-2">
            {doctor.items.map((r, i) => (
              <li key={i} className="flex gap-2.5 text-sm text-fg">
                <span className="mt-2 w-1.5 h-1.5 rounded-full bg-warning shrink-0" aria-hidden />
                <span>
                  <RichText text={r} />
                </span>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {englishReport && (
        <details className="rounded-2xl border border-line bg-surface px-4 py-3 text-sm group" lang="en">
          <summary className="cursor-pointer select-none flex items-center gap-2 text-muted font-medium">
            <Languages className="w-4 h-4" aria-hidden />
            {result.translationQuality === "low" ? t.machineTranslated : t.showEnglish}
          </summary>
          <div className="mt-3 space-y-3 text-fg">
            {englishReport.sections.map((s, i) => (
              <div key={i}>
                {s.heading && <p className="font-semibold">{s.heading}</p>}
                {s.paragraphs.map((p, j) => (
                  <p key={j} className="text-muted">
                    <RichText text={p} />
                  </p>
                ))}
                {s.items.length > 0 && (
                  <ul className="mt-1 list-disc pl-5 space-y-1 text-muted">
                    {s.items.map((it, j) => (
                      <li key={j}>
                        <RichText text={it} />
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            ))}
          </div>
        </details>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-2 no-print">
        {onFindCare && (
          <Button variant="primary" onClick={onFindCare} className="w-full sm:w-auto">
            <MapPin className="w-4 h-4" aria-hidden />
            {t.findCare}
          </Button>
        )}
        <Button
          variant="secondary"
          onClick={() => (speaking ? speaker.stop() : readAloud())}
          aria-pressed={speaking}
          loading={speaker.loadingId === speakId}
        >
          {speaker.loadingId === speakId ? null : speaking ? <VolumeX className="w-4 h-4" aria-hidden /> : <Volume2 className="w-4 h-4" aria-hidden />}
          {speaking ? t.stopReading : t.readAloud}
        </Button>
        <SpeedControl />
        <Button variant="secondary" onClick={() => setShowDoctor(true)}>
          <QrCode className="w-4 h-4" aria-hidden />
          {t.shareDoctor}
        </Button>
        {!readOnly && urgency !== "emergency" && (
          <Button variant="secondary" onClick={() => downloadReminder(t.reminderTitle, t.reminderBody)}>
            <BellRing className="w-4 h-4" aria-hidden />
            {t.remindTomorrow}
          </Button>
        )}
        <Button variant="secondary" onClick={copy} aria-live="polite">
          {copied ? <CheckCircle2 className="w-4 h-4 text-success" aria-hidden /> : <Copy className="w-4 h-4" aria-hidden />}
          {copied ? t.copied : t.copy}
        </Button>
        <Button variant="secondary" onClick={download}>
          <Download className="w-4 h-4" aria-hidden />
          {t.download}
        </Button>
        <Button variant="secondary" onClick={() => window.print()} className="hidden sm:inline-flex">
          <Printer className="w-4 h-4" aria-hidden />
          {t.print}
        </Button>
        {!readOnly && onCheckAnother && (
          <Button variant="ghost" onClick={onCheckAnother}>
            <RotateCcw className="w-4 h-4" aria-hidden />
            {t.checkAnother}
          </Button>
        )}
      </div>

      {urgency !== "emergency" && (
        <div className="flex flex-wrap items-center gap-2 text-sm no-print">
          <span className="text-muted">{t.helplinesTitle}:</span>
          <a href="tel:104" className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-line text-fg hover:bg-surface-2">
            <Phone className="w-3.5 h-3.5 text-primary" aria-hidden />
            {t.helpline104}
          </a>
          <a
            href="https://esanjeevani.mohfw.gov.in/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-full border border-line text-fg hover:bg-surface-2"
          >
            <ExternalLink className="w-3.5 h-3.5 text-primary" aria-hidden />
            {t.teleconsult}
          </a>
        </div>
      )}

      {showDoctor && <DoctorSummary result={result} onClose={() => setShowDoctor(false)} />}

      {!speaking && speaker.missing.length > 0 && (
        <p className="text-xs text-warning" role="status">
          {fmt(t.noVoiceForLang, { lang: speaker.missing.map((l) => LANGUAGE_MAP[l].nativeLabel).join(", ") })}
        </p>
      )}

      <p className="text-xs text-subtle leading-relaxed">
        {report.disclaimer ? stripMarkdown(report.disclaimer) : t.disclaimerText} ·{" "}
        {fmt(t.generatedAt, { date: new Date(result.createdAt).toLocaleString(getLocale(), { dateStyle: "medium", timeStyle: "short" }) })}
      </p>
    </section>
  );
}
