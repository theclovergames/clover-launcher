import { useEffect, useState } from "react";

import { HomeLandscape } from "@/components/HomeLandscape";
import { usePageVisible } from "@/components/PageLayer";
import { api } from "@/lib/api";
import type { Scene } from "@/lib/appearance";
import { cachedWeather, landscapeAt } from "@/lib/home-weather";
import type { Weather } from "@/types";

const currentWeather = cachedWeather(() => api.weather());

/** Seul l’accueil visible entretient l’horloge. Les miniatures restent indépendantes du relais. */
export function LiveLandscape({ scene, skyWeather }: { scene: Scene; skyWeather: boolean }) {
  const visible = usePageVisible();
  const [now, setNow] = useState(() => new Date());
  const [weather, setWeather] = useState<Weather | null>(null);

  useEffect(() => {
    if (!visible) return;
    let timer: number;
    let request = 0;
    const sync = () => {
      window.clearTimeout(timer);
      const ticket = ++request;
      if (document.hidden) return;
      const date = new Date();
      setNow(date);
      void currentWeather(skyWeather, date.getTime()).then((value) => {
        if (ticket === request) setWeather(value);
      });
      timer = window.setTimeout(sync, 60_000 - (date.getTime() % 60_000));
    };
    sync();
    document.addEventListener("visibilitychange", sync);
    return () => {
      ++request;
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", sync);
    };
  }, [visible, skyWeather]);

  return <HomeLandscape scene={scene} sky={landscapeAt(now, skyWeather ? weather : null)} />;
}
