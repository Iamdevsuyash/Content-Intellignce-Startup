/**
 * Local conditions — the weather, air quality and season the audience is living through today.
 * Not a social trend, but the most reliable hook for local businesses ("AQI 158 in Varanasi
 * today", "38°C this week"). Open-Meteo forecast and air-quality APIs: free, no key.
 */
import { fetchJson, signalId } from "../http";
import type { TrendQuery, TrendSignal, TrendSource } from "../types";

interface Forecast {
  current?: { temperature_2m?: number; relative_humidity_2m?: number };
  daily?: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_sum: number[]; uv_index_max: number[] };
}
interface AirQuality {
  current?: { us_aqi?: number; pm2_5?: number };
}

export function aqiBand(aqi: number) {
  if (aqi <= 50) return "good";
  if (aqi <= 100) return "moderate";
  if (aqi <= 150) return "unhealthy for sensitive groups";
  if (aqi <= 200) return "unhealthy";
  if (aqi <= 300) return "very unhealthy";
  return "hazardous";
}

/** Plain-language conditions worth posting about. Ordinary days produce nothing. */
export function describeConditions(city: string, f: Forecast, a: AirQuality, today = new Date()): { title: string; summary: string; strength: number }[] {
  const out: { title: string; summary: string; strength: number }[] = [];
  const d = f.daily;
  if (d?.time.length) {
    const maxT = Math.max(...d.temperature_2m_max);
    const minT = Math.min(...d.temperature_2m_min);
    const rain = d.precipitation_sum.reduce((s, v) => s + (v ?? 0), 0);
    const uv = Math.max(...d.uv_index_max);
    if (maxT >= 38) out.push({ title: `Heatwave in ${city}: up to ${Math.round(maxT)}°C`, summary: `Forecast highs of ${Math.round(maxT)}°C over the next ${d.time.length} days.`, strength: Math.min(100, 50 + (maxT - 38) * 8) });
    else if (maxT >= 34) out.push({ title: `Hot days in ${city}: ${Math.round(maxT)}°C`, summary: `Highs around ${Math.round(maxT)}°C this week.`, strength: 40 });
    if (minT <= 8) out.push({ title: `Cold wave in ${city}: lows of ${Math.round(minT)}°C`, summary: `Night temperatures down to ${Math.round(minT)}°C.`, strength: Math.min(100, 50 + (8 - minT) * 8) });
    if (rain >= 25) out.push({ title: `Heavy rain expected in ${city}`, summary: `${Math.round(rain)} mm of rain forecast over ${d.time.length} days.`, strength: Math.min(100, 40 + rain) });
    else if (rain >= 5) out.push({ title: `Rainy days in ${city}`, summary: `${Math.round(rain)} mm of rain forecast this week.`, strength: 35 });
    if (uv >= 8) out.push({ title: `Very high UV in ${city} (UV ${Math.round(uv)})`, summary: `UV index up to ${Math.round(uv)} — sun protection matters.`, strength: 45 });
    if ((f.current?.relative_humidity_2m ?? 0) >= 85 && maxT >= 28) out.push({ title: `Humid and sticky in ${city}`, summary: `Humidity ${f.current!.relative_humidity_2m}% with ${Math.round(maxT)}°C.`, strength: 30 });
  }
  const aqi = a.current?.us_aqi;
  if (aqi !== undefined && aqi > 100) {
    out.push({ title: `Air quality is ${aqiBand(aqi)} in ${city} (AQI ${Math.round(aqi)})`, summary: `US AQI ${Math.round(aqi)}, PM2.5 ${Math.round(a.current?.pm2_5 ?? 0)} µg/m³ today.`, strength: Math.min(100, 40 + (aqi - 100) / 2) });
  }
  const season = indianSeason(today);
  if (season) out.push({ title: season, summary: "Seasonal context for the coming weeks.", strength: 25 });
  return out;
}

/** Season/festival window for India — enough context for hooks; the trend feeds supply specifics. */
export function indianSeason(d: Date): string | null {
  const m = d.getUTCMonth() + 1;
  if (m === 10 || m === 11) return "Festive season (Navratri, Dussehra, Diwali, Chhath)";
  if (m === 12 || m === 1) return "Winter and wedding season";
  if (m >= 3 && m <= 5) return "Summer and exam season";
  if (m >= 6 && m <= 9) return "Monsoon season";
  return null;
}

export const localConditionsSource: TrendSource = {
  id: "local-conditions",
  label: "Local weather & air",
  platform: "Open-Meteo",
  async fetch(q: TrendQuery) {
    const { latitude, longitude, city, country } = q.location;
    if (latitude === undefined || longitude === undefined) return { signals: [], via: "no-coordinates" };
    const fetchedAt = new Date().toISOString();
    const [forecast, air] = await Promise.all([
      fetchJson<Forecast>(
        `https://api.open-meteo.com/v1/forecast?latitude=${latitude}&longitude=${longitude}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,uv_index_max&current=temperature_2m,relative_humidity_2m&timezone=auto&forecast_days=3`,
        { signal: q.signal, ttlMs: 3 * 3600_000 },
      ),
      fetchJson<AirQuality>(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${latitude}&longitude=${longitude}&current=pm2_5,us_aqi`, { signal: q.signal, ttlMs: 3 * 3600_000 }).catch(() => ({}) as AirQuality),
    ]);
    const conditions = describeConditions(city, forecast, air).filter((c) => country === "IN" || !c.title.includes("season"));
    const signals: TrendSignal[] = conditions.map((c, i) => ({
      id: signalId("local-conditions", c.title),
      source: "local-conditions",
      kind: "condition",
      title: c.title,
      summary: c.summary,
      hashtags: [],
      locality: { level: "city", name: city },
      metrics: { rank: i + 1, intensity: Math.round(c.strength) },
      fetchedAt,
    }));
    return { signals, via: "open-meteo" };
  },
};
