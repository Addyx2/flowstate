/** Straight-line distance in miles between two points (haversine). */
export function milesBetween(
  a: { lat: number | null; lng: number | null },
  b: { lat: number | null; lng: number | null },
): number | null {
  if (a.lat == null || a.lng == null || b.lat == null || b.lng == null)
    return null;
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.asin(Math.sqrt(h));
}

/**
 * Looks up a UK postcode's coordinates (postcodes.io, a free public service).
 * Only the postcode is sent. Returns null when it can't be found or reached,
 * and distance-based checks then say "distance unknown".
 */
export async function geocodePostcode(
  postcode: string | null | undefined,
): Promise<{ lat: number; lng: number } | null> {
  const clean = postcode?.replace(/\s+/g, "").toUpperCase();
  if (!clean || !/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(clean)) return null;
  try {
    const res = await fetch(`https://api.postcodes.io/postcodes/${clean}`, {
      signal: AbortSignal.timeout(3_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      result?: { latitude?: number; longitude?: number };
    };
    const { latitude, longitude } = json.result ?? {};
    return typeof latitude === "number" && typeof longitude === "number"
      ? { lat: latitude, lng: longitude }
      : null;
  } catch {
    return null;
  }
}

/** Looks up to 100 postcodes in one request. Unknown ones are simply missing. */
export async function geocodePostcodes(
  postcodes: string[],
): Promise<Map<string, { lat: number; lng: number }>> {
  const out = new Map<string, { lat: number; lng: number }>();
  const clean = [
    ...new Set(
      postcodes
        .map((p) => p.replace(/\s+/g, "").toUpperCase())
        .filter((p) => /^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(p)),
    ),
  ];
  for (let i = 0; i < clean.length; i += 100) {
    try {
      const res = await fetch("https://api.postcodes.io/postcodes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ postcodes: clean.slice(i, i + 100) }),
        signal: AbortSignal.timeout(5_000),
      });
      if (!res.ok) continue;
      const json = (await res.json()) as {
        result?: {
          query: string;
          result: { latitude: number; longitude: number } | null;
        }[];
      };
      for (const r of json.result ?? [])
        if (r.result)
          out.set(r.query.replace(/\s+/g, "").toUpperCase(), {
            lat: r.result.latitude,
            lng: r.result.longitude,
          });
    } catch {
      // unreachable: distances show as unknown
    }
  }
  return out;
}

/**
 * A full postcode ("S10 3JJ") or just its area ("S10"), as coordinates. Areas
 * use the middle of the postcode district: good enough for "nearby carers".
 */
export async function geocodeArea(
  code: string | null | undefined,
): Promise<{ lat: number; lng: number } | null> {
  const clean = code?.replace(/\s+/g, "").toUpperCase();
  if (!clean) return null;
  if (/^[A-Z]{1,2}\d[A-Z\d]?\d[A-Z]{2}$/.test(clean))
    return geocodePostcode(clean);
  if (!/^[A-Z]{1,2}\d[A-Z\d]?$/.test(clean)) return null;
  try {
    const res = await fetch(`https://api.postcodes.io/outcodes/${clean}`, {
      signal: AbortSignal.timeout(3_000),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      result?: { latitude?: number; longitude?: number };
    };
    const { latitude, longitude } = json.result ?? {};
    return typeof latitude === "number" && typeof longitude === "number"
      ? { lat: latitude, lng: longitude }
      : null;
  } catch {
    return null;
  }
}
