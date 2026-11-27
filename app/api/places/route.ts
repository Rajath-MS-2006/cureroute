import { NextRequest, NextResponse } from "next/server";

interface OverpassElement {
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

const ENDPOINTS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
];

const num = (v: string | null) => (v === null || v.trim() === "" ? NaN : Number(v));

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const lat = num(searchParams.get("lat"));
  const lng = num(searchParams.get("lng"));
  const radiusRaw = num(searchParams.get("radius") ?? "3000");

  // Validate before interpolating into the Overpass query.
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ error: "Valid latitude (lat) and longitude (lng) are required." }, { status: 400 });
  }
  const radius = Number.isFinite(radiusRaw) ? Math.min(Math.max(Math.round(radiusRaw), 100), 10_000) : 3000;

  const around = `around:${radius},${lat.toFixed(6)},${lng.toFixed(6)}`;
  const query = `[out:json][timeout:25];(node["amenity"~"^(pharmacy|hospital|clinic)$"](${around});way["amenity"~"^(pharmacy|hospital|clinic)$"](${around}););out center;`;

  let data: { elements?: OverpassElement[] } | null = null;
  let lastError = "";
  let lastStatus = 502;

  for (const endpoint of ENDPOINTS) {
    try {
      const response = await fetch(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
          "User-Agent": "CureRoute/1.0 (health triage pharmacy finder)",
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(20_000),
      });
      if (response.ok) {
        data = await response.json();
        break;
      }
      lastError = (await response.text()).slice(0, 200);
      lastStatus = response.status;
      console.warn(`Overpass error at ${endpoint}: ${response.status}`);
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      lastStatus = 504;
      console.warn(`Overpass fetch failed at ${endpoint}: ${lastError}`);
    }
  }

  if (!data) {
    return NextResponse.json({ error: `All Overpass endpoints failed (${lastStatus}): ${lastError}` }, { status: 502 });
  }

  const facilities = (data.elements ?? [])
    .map((el) => {
      const elLat = el.lat ?? el.center?.lat;
      const elLon = el.lon ?? el.center?.lon;
      const amenity = el.tags?.amenity || "pharmacy";
      return {
        id: el.id,
        name: el.tags?.name || el.tags?.["name:en"] || "Unknown Facility",
        lat: elLat,
        lng: elLon,
        amenity,
        address: amenity.charAt(0).toUpperCase() + amenity.slice(1),
        phone: el.tags?.phone || el.tags?.["contact:phone"] || null,
        inStock: [] as string[],
      };
    })
    .filter((f) => typeof f.lat === "number" && typeof f.lng === "number");

  return NextResponse.json({ facilities }, { headers: { "Cache-Control": "no-store" } });
}
