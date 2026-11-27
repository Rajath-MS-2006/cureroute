"use client";

import { useState } from "react";
import { FileText, Loader2, Pill, ShieldAlert, X } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import type { Attachment } from "@/hooks/useTriage";
import { Button, ErrorAlert } from "@/components/ui";

function formatSize(bytes: number) {
  return bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export default function AttachmentCard({
  attachment,
  onRemove,
  needsConfirm,
}: {
  attachment: Attachment;
  onRemove: () => void;
  /** Ask before removing when an assessment is under way (removing restarts it). */
  needsConfirm: boolean;
}) {
  const { t } = useLanguage();
  const [confirming, setConfirming] = useState(false);
  const { status } = attachment;

  return (
    <div className="rounded-xl border border-line bg-surface-2/60 p-3 animate-fade-in">
      <div className="flex items-center gap-3">
        {attachment.preview ? (
          // eslint-disable-next-line @next/next/no-img-element -- local data: URL preview
          <img src={attachment.preview} alt="" className="w-11 h-11 rounded-lg object-cover border border-line shrink-0" />
        ) : (
          <div className="w-11 h-11 rounded-lg bg-surface border border-line flex items-center justify-center shrink-0">
            <FileText className="w-5 h-5 text-accent" aria-hidden />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-fg truncate">{attachment.name}</p>
          <p className="text-xs text-subtle">
            {attachment.type === "application/pdf" ? "PDF" : attachment.type.replace("image/", "").toUpperCase()} · {formatSize(attachment.size)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => (needsConfirm ? setConfirming(true) : onRemove())}
          aria-label={t.attachRemove}
          title={t.attachRemove}
          className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-muted hover:text-danger hover:bg-danger/10 cursor-pointer"
        >
          <X className="w-4 h-4" aria-hidden />
        </button>
      </div>

      {confirming && (
        <div className="mt-3 rounded-lg border border-warning/30 bg-warning/8 p-3" role="alertdialog" aria-label={t.attachRemove}>
          <p className="text-sm text-fg">{t.attachRemoveConfirm}</p>
          <div className="mt-2.5 flex flex-wrap gap-2">
            <Button size="sm" variant="danger" onClick={onRemove}>
              {t.removeAndRestart}
            </Button>
            <Button size="sm" variant="secondary" onClick={() => setConfirming(false)}>
              {t.keep}
            </Button>
          </div>
        </div>
      )}

      <div className="mt-2.5" aria-live="polite">
        {status === "reading" && (
          <p className="flex items-center gap-2 text-sm text-muted">
            <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden />
            {t.attachReading}
          </p>
        )}
        {status === "done" && (attachment.allergies.length > 0 || attachment.medications.length > 0) && (
          <div className="space-y-2">
            <p className="text-xs text-muted">{t.attachFound}</p>
            {attachment.allergies.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-warning">
                  <ShieldAlert className="w-3.5 h-3.5" aria-hidden />
                  {t.allergiesLabel}:
                </span>
                {attachment.allergies.map((a) => (
                  <span key={a} className="rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-xs text-fg">
                    {a}
                  </span>
                ))}
              </div>
            )}
            {attachment.medications.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-xs font-medium text-accent">
                  <Pill className="w-3.5 h-3.5" aria-hidden />
                  {t.medicationsLabel}:
                </span>
                {attachment.medications.map((m) => (
                  <span key={m} className="rounded-full border border-line bg-surface px-2 py-0.5 text-xs text-fg">
                    {m}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
        {status === "done" && attachment.allergies.length === 0 && attachment.medications.length === 0 && (
          <p className="text-sm text-muted">{t.attachNone}</p>
        )}
        {status === "error" && attachment.error && <ErrorAlert error={{ ...attachment.error, retryable: false }} extra={<p className="text-xs text-muted mt-0.5">{t.attachFailed}</p>} />}
        <p className="mt-2 text-[11px] leading-snug text-subtle">{t.attachNote}</p>
      </div>
    </div>
  );
}
