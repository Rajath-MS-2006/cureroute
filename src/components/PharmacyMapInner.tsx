"use client";

import { useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, Popup, TileLayer, useMap } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { Building2, Cross, ExternalLink, Loader2, Navigation, Phone, Pill } from "lucide-react";
import { fmt, useLanguage } from "@/context/LanguageContext";
import { openState } from "@/lib/openingHours";
import type { FacilityType, Pharmacy } from "@/types";
import { ErrorAlert, cx } from "@/components/ui";

const COLORS: Record<FacilityType, string> = { pharmacy: "#0d9488", hospital: "#dc2626", clinic: "#2563eb" };
const GLYPH: Record<FacilityType, string> = { pharmacy: "℞", hospital: "H", clinic: "+" };

function pin(type: FacilityType) {
  return L.divIcon({
    html: `<div style="width:30px;height:30px;border-radius:9px;background:${COLORS[type]};border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:#fff;font:700 14px/1 system-ui,sans-serif">${GLYPH[type]}</div>`,
    className: "",
    iconSize: [30, 30],
    iconAnchor: [15, 15],
    popupAnchor: [0, -16],
  });
}
const ICONS = { pharmacy: pin("pharmacy"), hospital: pin("hospital"), clinic: pin("clinic") };
const USER_ICON = L.divIcon({
  html: `<div style="width:18px;height:18px;border-radius:50%;background:#14b8a6;border:3px solid #fff;box-shadow:0 0 0 6px rgba(20,184,166,.25)"></div>`,
  className: "",
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function typeOf(p: Pharmacy): FacilityType {
  const a = (p.amenity || p.address || "").toLowerCase();
  if (a.includes("hospital")) return "hospital";
  if (a.includes("clinic")) return "clinic";
  return "pharmacy";
}

/** Great-circle distance in metres. */
function distance(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371e3;
  const r = Math.PI / 180;
  const a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lng2 - lng1) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

const fmtDist = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`);
const directionsUrl = (p: { lat: number; lng: number }) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;

function Recenter({ lat, lng }: { lat: number; lng: number }) {
  const map = useMap();
  useEffect(() => {
    map.setView([lat, lng], 15);
  }, [lat, lng, map]);
  return null;
}

type Place = Pharmacy & { type: FacilityType; dist: number };

/** "Open now" / "Closed now" from OpenStreetMap opening_hours, shown only when it can be read. */
function HoursBadge({ hours }: { hours?: string | null }) {
  const { t } = useLanguage();
  const st = openState(hours);
  if (st === "unknown")
    return hours ? (
      <span className="max-w-[14rem] truncate" title={hours}>
        · {hours}
      </span>
    ) : null;
  const map = { always: [t.open24, "bg-success/12 text-success"], open: [t.openNow, "bg-success/12 text-success"], closed: [t.closedNow, "bg-danger/10 text-danger"] } as const;
  const [label, cls] = map[st];
  return (
    <span className={`rounded-full px-1.5 py-px font-medium ${cls}`} title={hours ?? undefined}>
      {label}
    </span>
  );
}

export default function PharmacyMapInner({ lat, lng }: { lat: number; lng: number }) {
  const { t } = useLanguage();
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [filter, setFilter] = useState<FacilityType | "all" | "govt">("all");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    const ctrl = new AbortController();
    (async () => {
      setFailed(false);
      setPlaces(null);
      try {
        const res = await fetch(`/api/places?lat=${lat.toFixed(3)}&lng=${lng.toFixed(3)}&radius=3000`, { signal: ctrl.signal });
        if (!res.ok) throw new Error(String(res.status));
        const data = (await res.json()) as { facilities?: Pharmacy[] };
        if (!alive) return;
        const list = (data.facilities ?? [])
          .map((p) => ({ ...p, type: typeOf(p), dist: distance(lat, lng, p.lat, p.lng) }))
          .sort((a, b) => a.dist - b.dist);
        setPlaces(list);
      } catch {
        if (alive && !ctrl.signal.aborted) setFailed(true);
      }
    })();
    return () => {
      alive = false;
      ctrl.abort();
    };
  }, [lat, lng, attempt]);

  const label: Record<FacilityType, string> = { pharmacy: t.typePharmacy, hospital: t.typeHospital, clinic: t.typeClinic };
  const shown = useMemo(
    () => (places ?? []).filter((p) => filter === "all" || (filter === "govt" ? p.govt : p.type === filter)),
    [places, filter]
  );
  const counts = useMemo(() => {
    const c = { pharmacy: 0, hospital: 0, clinic: 0, govt: 0 };
    (places ?? []).forEach((p) => {
      c[p.type]++;
      if (p.govt) c.govt++;
    });
    return c;
  }, [places]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2" aria-live="polite">
        {places === null && !failed && (
          <span className="flex items-center gap-2 text-sm text-muted">
            <Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden />
            {t.placesLoading}
          </span>
        )}
        {places && (
          <>
            <span className="flex items-center gap-1.5 text-sm text-muted mr-1">
              <Navigation className="w-4 h-4 text-primary" aria-hidden />
              {fmt(t.placesCount, { n: places.length })}
            </span>
            <div className="flex flex-wrap gap-1.5" role="group">
              {(["all", "pharmacy", "hospital", "clinic", "govt"] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={cx(
                    "h-8 px-3 rounded-full text-xs font-medium border transition-colors cursor-pointer",
                    filter === f ? "bg-primary text-primary-fg border-primary" : "border-line text-muted hover:text-fg hover:bg-surface-2"
                  )}
                >
                  {f === "all" ? t.filterAll : f === "govt" ? t.typeGovt : label[f]}
                  {f !== "all" && <span className="ml-1 opacity-70 tabular-nums">{counts[f]}</span>}
                </button>
              ))}
            </div>
          </>
        )}
      </div>

      {failed && <ErrorAlert error={{ key: "placesFailed", retryable: true }} onRetry={() => setAttempt((a) => a + 1)} />}

      <div className="rounded-xl overflow-hidden border border-line isolate">
        <MapContainer center={[lat, lng]} zoom={15} scrollWheelZoom={false} className="h-[300px] sm:h-[380px] lg:h-[420px] w-full z-0">
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <Recenter lat={lat} lng={lng} />
          <Marker position={[lat, lng]} icon={USER_ICON}>
            <Popup>{t.youAreHere}</Popup>
          </Marker>
          {shown.map((p) => (
            <Marker key={p.id} position={[p.lat, p.lng]} icon={ICONS[p.type]}>
              <Popup>
                <div className="min-w-[180px]">
                  <p className="font-semibold text-[14px]">{p.name === "Unknown Facility" ? t.unnamed : p.name}</p>
                  <p className="text-xs opacity-70 mt-0.5">
                    {label[p.type]} · {fmt(t.away, { d: fmtDist(p.dist) })}
                  </p>
                  <a href={directionsUrl(p)} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs font-semibold" style={{ color: "var(--primary)" }}>
                    {t.directions} →
                  </a>
                </div>
              </Popup>
            </Marker>
          ))}
        </MapContainer>
      </div>

      {places && places.length === 0 && <p className="text-sm text-muted">{t.placesNone}</p>}

      {shown.length > 0 && (
        <>
          <ul className="grid gap-2 sm:grid-cols-2">
            {shown.slice(0, 12).map((p) => {
              const Icon = p.type === "hospital" ? Building2 : p.type === "clinic" ? Cross : Pill;
              return (
                <li key={p.id} className="flex items-center gap-3 rounded-xl border border-line bg-surface p-3">
                  <span
                    className={cx(
                      "w-10 h-10 rounded-lg flex items-center justify-center shrink-0",
                      p.type === "hospital" ? "bg-danger/10 text-danger" : p.type === "clinic" ? "bg-info/10 text-info" : "bg-primary/10 text-primary"
                    )}
                  >
                    <Icon className="w-5 h-5" aria-hidden />
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-medium text-fg truncate">{p.name === "Unknown Facility" ? t.unnamed : p.name}</span>
                    <span className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted">
                      {label[p.type]} · {fmtDist(p.dist)}
                      <HoursBadge hours={p.openingHours} />
                      {p.janAushadhi ? (
                        <span className="rounded-full bg-success/12 text-success px-1.5 py-px font-medium">{t.janAushadhi}</span>
                      ) : p.govt ? (
                        <span className="rounded-full bg-info/12 text-info px-1.5 py-px font-medium">{t.govtFacility}</span>
                      ) : null}
                    </span>
                  </span>
                  {p.phone && (
                    <a
                      href={`tel:${p.phone.split(/[;,]/)[0].replace(/[^\d+]/g, "")}`}
                      aria-label={`${p.phone}`}
                      className="inline-flex items-center justify-center h-9 w-9 rounded-lg border border-line text-fg hover:bg-surface-2 shrink-0"
                    >
                      <Phone className="w-3.5 h-3.5" aria-hidden />
                    </a>
                  )}
                  <a
                    href={directionsUrl(p)}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`${t.directions}: ${p.name}`}
                    className="inline-flex items-center justify-center gap-1.5 h-9 px-3 rounded-lg border border-line bg-surface text-sm font-medium text-fg hover:bg-surface-2 shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" aria-hidden />
                    <span className="hidden min-[400px]:inline">{t.directions}</span>
                  </a>
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-subtle">{t.stockNote}</p>
        </>
      )}
    </div>
  );
}
