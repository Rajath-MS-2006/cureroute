"use client";

import { useCallback, useState } from "react";
import dynamic from "next/dynamic";
import { Loader2, LocateFixed, MapPin } from "lucide-react";
import { useLanguage } from "@/context/LanguageContext";
import type { UiError } from "@/lib/errors";
import { Button, Card, ErrorAlert } from "@/components/ui";

const PharmacyMapInner = dynamic(() => import("@/components/PharmacyMapInner"), {
  ssr: false,
  loading: () => (
    <div className="flex items-center justify-center h-[320px] sm:h-[400px] rounded-xl border border-line bg-surface-2">
      <Loader2 className="w-6 h-6 text-primary animate-spin" aria-hidden />
    </div>
  ),
});

type LocState = { kind: "idle" } | { kind: "locating" } | { kind: "ready"; lat: number; lng: number } | { kind: "error"; error: UiError };

/** Location is requested only when the user asks — never on page load. */
export default function PharmacyMap() {
  const { t } = useLanguage();
  const [loc, setLoc] = useState<LocState>({ kind: "idle" });

  const locate = useCallback(() => {
    if (!("geolocation" in navigator)) {
      setLoc({ kind: "error", error: { key: "locUnsupported" } });
      return;
    }
    setLoc({ kind: "locating" });
    navigator.geolocation.getCurrentPosition(
      (p) => setLoc({ kind: "ready", lat: p.coords.latitude, lng: p.coords.longitude }),
      (err) =>
        setLoc({
          kind: "error",
          error: err.code === err.PERMISSION_DENIED ? { key: "locDenied" } : { key: "locFailed", retryable: true },
        }),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 300_000 }
    );
  }, []);

  return (
    <Card as="section" id="map" className="p-4 sm:p-6 scroll-mt-20 animate-fade-in" aria-labelledby="map-title">
      <div className="flex items-start gap-3">
        <span className="w-10 h-10 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
          <MapPin className="w-5 h-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <h2 id="map-title" className="text-lg font-semibold text-fg">
            {t.nearbyTitle}
          </h2>
          <p className="text-sm text-muted">{t.nearbySubtitle}</p>
        </div>
      </div>

      <div className="mt-4">
        {loc.kind === "ready" ? (
          <PharmacyMapInner lat={loc.lat} lng={loc.lng} />
        ) : (
          <div className="rounded-xl border border-dashed border-line-strong bg-surface-2/50 p-5 sm:p-8 text-center">
            <Button variant="primary" size="lg" onClick={locate} loading={loc.kind === "locating"}>
              {loc.kind !== "locating" && <LocateFixed className="w-5 h-5" aria-hidden />}
              {loc.kind === "locating" ? t.locating : t.showMap}
            </Button>
            <p className="mt-3 text-xs text-subtle">{t.mapPrivacy}</p>
            {loc.kind === "error" && (
              <div className="mt-4 text-left">
                <ErrorAlert error={loc.error} onRetry={locate} />
              </div>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}
