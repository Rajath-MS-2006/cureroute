"use client";

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { AlertTriangle, Loader2, RotateCw, X } from "lucide-react";
import { fmt, useLanguage } from "@/context/LanguageContext";
import type { UiError } from "@/lib/errors";

export function cx(...parts: (string | false | null | undefined)[]) {
  return parts.filter(Boolean).join(" ");
}

type Variant = "primary" | "secondary" | "ghost" | "danger" | "soft";
type Size = "sm" | "md" | "lg" | "icon" | "icon-sm";

const VARIANTS: Record<Variant, string> = {
  primary: "bg-primary text-primary-fg hover:bg-primary-strong shadow-sm",
  secondary: "bg-surface text-fg border border-line hover:bg-surface-2 hover:border-line-strong",
  ghost: "text-muted hover:text-fg hover:bg-surface-2",
  danger: "bg-danger-solid text-white hover:brightness-110 shadow-sm",
  soft: "bg-primary/10 text-primary hover:bg-primary/15",
};

const SIZES: Record<Size, string> = {
  sm: "h-9 px-3 text-sm gap-1.5 rounded-lg",
  md: "h-11 px-4 text-sm gap-2 rounded-xl",
  lg: "h-12 px-5 text-base gap-2 rounded-xl",
  icon: "h-11 w-11 rounded-xl",
  "icon-sm": "h-9 w-9 rounded-lg",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", loading, className, children, disabled, type = "button", ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        "inline-flex items-center justify-center font-medium transition-colors select-none cursor-pointer shrink-0",
        "active:translate-y-px disabled:cursor-not-allowed disabled:opacity-50 disabled:active:translate-y-0",
        VARIANTS[variant],
        SIZES[size],
        className
      )}
      {...rest}
    >
      {loading ? <Loader2 className="w-4 h-4 animate-spin" aria-hidden /> : null}
      {children}
    </button>
  );
});

export function Card({ className, children, as: Tag = "div", ...rest }: { className?: string; children: ReactNode; as?: "div" | "section" | "aside" | "article" } & Record<string, unknown>) {
  return (
    <Tag className={cx("bg-surface border border-line rounded-2xl shadow-card", className)} {...rest}>
      {children}
    </Tag>
  );
}

export function SectionTitle({ icon, children, className }: { icon?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <h3 className={cx("flex items-center gap-2 text-sm font-semibold text-fg", className)}>
      {icon ? <span className="text-primary" aria-hidden>{icon}</span> : null}
      {children}
    </h3>
  );
}

/** Renders `**bold**` from backend text as <strong> without using innerHTML. */
export function RichText({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith("**") && p.endsWith("**") ? (
          <strong key={i} className="font-semibold text-fg">
            {p.slice(2, -2)}
          </strong>
        ) : (
          <span key={i}>{p}</span>
        )
      )}
    </>
  );
}

export function ErrorAlert({
  error,
  onRetry,
  onDismiss,
  extra,
  tone = "danger",
}: {
  error: UiError;
  onRetry?: () => void;
  onDismiss?: () => void;
  extra?: ReactNode;
  tone?: "danger" | "warning";
}) {
  const { t } = useLanguage();
  const color = tone === "danger" ? "text-danger border-danger/30 bg-danger/8" : "text-warning border-warning/30 bg-warning/8";
  return (
    <div role="alert" className={cx("rounded-xl border px-3.5 py-3 text-sm animate-fade-in", color)}>
      <div className="flex items-start gap-2.5">
        <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden />
        <div className="flex-1 min-w-0">
          <p className="text-fg">{fmt(t[error.key], error.vars ?? {})}</p>
          {extra}
          {error.detail ? (
            <details className="mt-1.5 text-xs text-muted">
              <summary className="cursor-pointer select-none">{t.errDetails}</summary>
              <p className="mt-1 break-words font-mono">{error.detail}</p>
            </details>
          ) : null}
          {onRetry && error.retryable ? (
            <Button size="sm" variant="secondary" className="mt-2.5" onClick={onRetry}>
              <RotateCw className="w-3.5 h-3.5" aria-hidden />
              {t.retry}
            </Button>
          ) : null}
        </div>
        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label={t.close}
            className="p-1 -m-1 rounded-md text-muted hover:text-fg cursor-pointer"
          >
            <X className="w-4 h-4" aria-hidden />
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function TypingDots({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1" role="status" aria-label={label}>
      <span className="w-1.5 h-1.5 rounded-full bg-current animate-dot" />
      <span className="w-1.5 h-1.5 rounded-full bg-current animate-dot [animation-delay:0.15s]" />
      <span className="w-1.5 h-1.5 rounded-full bg-current animate-dot [animation-delay:0.3s]" />
    </span>
  );
}
