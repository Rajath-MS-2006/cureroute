import type { UIStrings } from "@/i18n/en";
import { NlpAbortError, NlpError, NlpNetworkError, NlpTimeoutError } from "@/lib/nlp";

type StringKey = { [K in keyof UIStrings]: UIStrings[K] extends string ? K : never }[keyof UIStrings];

export interface UiError {
  /** Translated message key. */
  key: StringKey;
  /** Raw technical detail (English, from the backend) shown in a collapsible. */
  detail?: string;
  /** Whether a Retry action makes sense. */
  retryable?: boolean;
  /** Values for {placeholders} in the message. */
  vars?: Record<string, string | number>;
}

/** Map a thrown error to a localized message. Returns null for user-initiated cancellations. */
export function toUiError(e: unknown): UiError | null {
  if (e instanceof NlpAbortError) return null;
  if (e instanceof NlpNetworkError) return { key: "errOffline", retryable: true };
  if (e instanceof NlpTimeoutError) return { key: "errTimeout", retryable: true };
  if (e instanceof NlpError) {
    if (e.status === 503) return { key: "errUnavailable", detail: e.message, retryable: true };
    if (e.status >= 400 && e.status < 500) return { key: "errInvalid", detail: e.message, retryable: false };
    return { key: "errServer", detail: e.message, retryable: true };
  }
  return { key: "errUnknown", detail: e instanceof Error ? e.message : undefined, retryable: true };
}
