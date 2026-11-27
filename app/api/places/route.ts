import { NextRequest, NextResponse } from "next/server";

interface OverpassElement {
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface Facility {
  id: number;
  name: string;
  lat: number;
  lng: number;
  amenity: string;
  address: string;
  phone: string | null;
  openingHours: string | null;
  govt: boolean;
  janAushadhi: boolean;
  inStock: string[];
}

/** Public Overpass mirrors, queried in parallel; the first good answer wins. */
const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

const JAN_AUSHADHI = /jan\s*aushadh|janaushadh|pmbj|pradhan\s*mantri\s*bhartiya/i;
const GOVT_NAME = /\b(government|govt|cghs|primary health|community health|\bphc\b|\bchc\b|esi|district hospital|taluk|general hospital|urban health|sub.?centre|uphc)\b/i;

// Small in-memory cache: same ~100 m area & radius within 15 minutes reuses the answer.
const CACHE = new Map<string, { at: number; data: Facility[] }>();
const TTL = 15 * 60_000;

// Public Overpass servers can take 15-40 s when busy; allow the function enough time.
export const maxDuration = 60;

const num = (v: string | null) => (v === null || v.trim() === "" ? NaN : Number(v));

function toFacility(el: OverpassElement): Facility | null {
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  if (typeof lat !== "number" || typeof lng !== "number") return null;
  const tags = el.tags ?? {};
  const name = tags.name || tags["name:en"] || "Unknown Facility";
  const healthcare = tags.healthcare || "";
  let amenity = tags.amenity || (healthcare === "centre" ? "clinic" : healthcare) || "pharmacy";
  if (amenity === "doctors") amenity = "clinic";
  const janAushadhi = JAN_AUSHADHI.test(`${name} ${tags.brand ?? ""} ${tags.operator ?? ""}`);
  const govt =
    janAushadhi ||
    /government|public/i.test(tags["operator:type"] ?? "") ||
    GOVT_NAME.test(`${name} ${tags.operator ?? ""}`);
  return {
    id: el.id,
    name,
    lat,
    lng,
    amenity,
    address: amenity.charAt(0).toUpperCase() + amenity.slice(1),
    phone: tags.phone || tags["contact:phone"] || tags["contact:mobile"] || null,
    openingHours: tags.opening_hours || null,
    govt,
    janAushadhi,
    inStock: [],
  };
}

async function queryOne(endpoint: string, query: string, signal: AbortSignal) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
      "User-Agent": "CureRoute/1.0 (health triage pharmacy finder)",
    },
    body: `data=${encodeURIComponent(query)}`,
    signal,
  });
  if (!res.ok) throw new Error(`${endpoint} ${res.status}`);
  const data = (await res.json()) as { elements?: OverpassElement[]; remark?: string };
  if (!Array.isArray(data.elements)) throw new Error(`${endpoint} bad body`);
  return data.elements;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const lat = num(searchParams.get("lat"));
  const lng = num(searchParams.get("lng"));
  const radiusRaw = num(searchParams.get("radius") ?? "3000");

  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "Valid latitude (lat) and longitude (lng) are required." }, { status: 400 });
  }
  const radius = Number.isFinite(radiusRaw) ? Math.min(Math.max(Math.round(radiusRaw), 100), 10_000) : 3000;

  const key = `${lat.toFixed(3)},${lng.toFixed(3)},${radius}`;
  const hit = CACHE.get(key);
  if (hit && Date.now() - hit.at < TTL) {
    return NextResponse.json({ facilities: hit.data, cached: true }, { headers: { "Cache-Control": "public, s-maxage=900" } });
  }

  const around = `around:${radius},${lat.toFixed(6)},${lng.toFixed(6)}`;
  const query = `[out:json][timeout:40];(
    node["amenity"~"^(pharmacy|hospital|clinic|doctors)$"](${around});
    way["amenity"~"^(pharmacy|hospital|clinic|doctors)$"](${around});
    node["healthcare"="centre"](${around});
    way["healthcare"="centre"](${around});
  );out center tags;`;

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 45_000);
  let elements: OverpassElement[] | null = null;
  let error = "";
  try {
    elements = await Promise.any(ENDPOINTS.map((e) => queryOne(e, query, ctrl.signal)));
  } catch (e) {
    error = e instanceof AggregateError ? e.errors.map((x) => String(x?.message ?? x)).join("; ") : String(e);
  } finally {
    clearTimeout(timer);
    ctrl.abort(); // cancel the slower mirrors
  }

  if (!elements) {
    if (hit) return NextResponse.json({ facilities: hit.data, cached: true, stale: true });
    console.warn("All Overpass mirrors failed:", error);
    return NextResponse.json({ error: `All map servers failed: ${error.slice(0, 300)}` }, { status: 502 });
  }

  const seen = new Set<number>();
  const facilities = elements
    .map(toFacility)
    .filter((f): f is Facility => !!f && !seen.has(f.id) && (seen.add(f.id), true));

  CACHE.set(key, { at: Date.now(), data: facilities });
  if (CACHE.size > 500) CACHE.delete(CACHE.keys().next().value as string);
  return NextResponse.json({ facilities }, { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=3600" } });
}
