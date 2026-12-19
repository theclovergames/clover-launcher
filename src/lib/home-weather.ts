import type { Weather } from "../types.ts";
import { moonPhase, skyAt } from "./appearance.ts";

/** Une seule demande par demi-heure, même en cas d’échec ou de réouverture de la page. */
export function cachedWeather(load: () => Promise<Weather | null>) {
  let cache: { at: number; response: Promise<Weather | null> } | undefined;
  return (enabled: boolean, now: number) => {
    if (!enabled) return Promise.resolve(null);
    if (!cache || now < cache.at || now - cache.at >= 30 * 60_000) {
      cache = { at: now, response: Promise.resolve().then(load).catch(() => null) };
    }
    return cache.response;
  };
}

const conditions = {
  clear:    { clouds: 0, visibility: 1,    haze: 0 },
  fair:     { clouds: 1, visibility: 1,    haze: 0 },
  cloudy:   { clouds: 2, visibility: 0.48, haze: 0.22 },
  overcast: { clouds: 3, visibility: 0,    haze: 0.43 },
  fog:      { clouds: 1, visibility: 0,    haze: 0.35 },
  rain:     { clouds: 3, visibility: 0,    haze: 0.52 },
  storm:    { clouds: 3, visibility: 0,    haze: 0.74 },
  snow:     { clouds: 2, visibility: 0,    haze: 0.38 },
} satisfies Record<Weather["sky"], { clouds: number; visibility: number; haze: number }>;

export function landscapeAt(date: Date, weather: Weather | null) {
  const time = skyAt(date);
  const sky = weather?.sky ?? "fair";
  const storm = sky === "storm";
  const fall = storm || sky === "rain" ? "rain" : sky === "snow" ? "snow" : null;
  return {
    ...(conditions[sky] ?? conditions.fair),
    body: time.body,
    moon: moonPhase(date),
    night: time.night,
    dusk: time.dusk,
    // Arc à droite du skin et sous les commandes dans le repère 200 × 200 du paysage.
    x: 130 + time.x * 0.46,
    y: 44 + time.y * 0.54,
    storm,
    fog: sky === "fog",
    fall,
    heavy: weather?.heavy === true,
  };
}

export type LandscapeSky = ReturnType<typeof landscapeAt>;
