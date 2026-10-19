import { geocodeCity } from "../location/resolve";
import { isCityRegion } from "../regions";
import { fetchOrThrow, type TrendSource } from "./types";

/**
 * Local conditions — the weather and air the business's customers are living through: heat, cold,
 * heavy rain, strong UV, humidity, poor air. Not a social trend, but a reliable hook for local
 * businesses ("AQI 180 in Lucknow today"). Open-Meteo forecast and air-quality APIs: free, no key.
 * Ordinary days produce nothing. Each condition keeps one key per city, so today's reading updates
 * yesterday's row instead of adding one.
 */
export const weatherSource: TrendSource = {
  id: "weather",
  minIntervalHours: 3,
  enabled: () => process.env.TRENDS_WEATHER_DISABLED !== "true",
  supports: isCityRegion,
  async fetch({ region, place, fetch }) {
    if (!place) return [];
    const at = place.lat !== undefined && place.lng !== undefined ? { lat: place.lat, lng: place.lng } : await geocodeCity(place.city, place.stateCode, fetch);
    if (!at) return [];
    const forecastUrl = `https://api.open-meteo.com/v1/forecast?latitude=${at.lat}&longitude=${at.lng}&daily=temperature_2m_max,temperature_2m_min,precipitation_sum,uv_index_max&current=relative_humidity_2m&timezone=auto&forecast_days=3`;
    const airUrl = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${at.lat}&longitude=${at.lng}&current=pm2_5,us_aqi`;
    const [forecast, air] = await Promise.all([
      fetchOrThrow(fetch, "weather", forecastUrl).then((r) => r.json() as Promise<Forecast>),
      fetchOrThrow(fetch, "weather", airUrl)
        .then((r) => r.json() as Promise<AirQuality>)
        .catch(() => ({}) as AirQuality),
    ]);
    return describeConditions(place.city, forecast, air).map((c) => ({
      source: "weather" as const,
      key: `${c.condition} ${place.key}`,
      title: c.title,
      kind: "local" as const,
      region,
      language: "en",
      traffic: Math.round(c.strength),
      newsItems: [],
    }));
  },
};

export interface Forecast {
  current?: { relative_humidity_2m?: number };
  daily?: { time: string[]; temperature_2m_max: number[]; temperature_2m_min: number[]; precipitation_sum: number[]; uv_index_max: number[] };
}

export interface AirQuality {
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

/** Conditions worth posting about, with a 0-100 strength. Pure. */
export function describeConditions(city: string, f: Forecast, a: AirQuality): { condition: string; title: string; strength: number }[] {
  const out: { condition: string; title: string; strength: number }[] = [];
  const d = f.daily;
  if (d?.time.length) {
    const maxT = Math.max(...d.temperature_2m_max);
    const minT = Math.min(...d.temperature_2m_min);
    const rain = d.precipitation_sum.reduce((s, v) => s + (v ?? 0), 0);
    const uv = Math.max(...d.uv_index_max);
    if (maxT >= 38) out.push({ condition: "heat", title: `Heatwave in ${city}: up to ${Math.round(maxT)}°C`, strength: Math.min(100, 50 + (maxT - 38) * 8) });
    else if (maxT >= 34) out.push({ condition: "heat", title: `Hot days in ${city}: ${Math.round(maxT)}°C`, strength: 40 });
    if (minT <= 8) out.push({ condition: "cold", title: `Cold wave in ${city}: lows of ${Math.round(minT)}°C`, strength: Math.min(100, 50 + (8 - minT) * 8) });
    if (rain >= 25) out.push({ condition: "rain", title: `Heavy rain expected in ${city}`, strength: Math.min(100, 40 + rain) });
    else if (rain >= 5) out.push({ condition: "rain", title: `Rainy days in ${city}`, strength: 35 });
    if (uv >= 8) out.push({ condition: "uv", title: `Very high UV in ${city} (UV ${Math.round(uv)})`, strength: 45 });
    if ((f.current?.relative_humidity_2m ?? 0) >= 85 && maxT >= 28) out.push({ condition: "humid", title: `Humid and sticky in ${city}`, strength: 30 });
  }
  const aqi = a.current?.us_aqi;
  if (aqi !== undefined && aqi > 100) out.push({ condition: "air", title: `Air quality is ${aqiBand(aqi)} in ${city} (AQI ${Math.round(aqi)})`, strength: Math.min(100, 40 + (aqi - 100) / 2) });
  return out;
}
