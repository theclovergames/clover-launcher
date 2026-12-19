import { useId } from "react";

import { Clouds, Precipitation } from "@/components/LandscapeWeather";
import { SCENES, type Scene } from "@/lib/appearance";
import type { LandscapeSky } from "@/lib/home-weather";

function tint(base: string, light: string, amount: number) {
  return amount ? `color-mix(in srgb, ${base}, ${light} ${amount * 100}%)` : base;
}

/** Miniatures de jour et paysage de l’accueil partagent le même relief. */
export function HomeLandscape({ scene, sky }: { scene: Scene; sky?: LandscapeSky }) {
  const palette = SCENES[scene];
  const { night = 0, dusk = 0, haze = 0, x = 153, y = 79, visibility = 1 } = sky ?? {};
  const snow = sky?.fall === "snow";
  const color = tint(tint(palette.color, "#384259", haze), "#0c1330", night * 0.76);
  const sunset = tint(palette.horizon, "#ffa673", dusk * 0.95);
  const horizon = tint(tint(sunset, snow ? "#ffffff" : "#596580", haze), "#3c518a", night * 0.69);
  const ridge = tint(tint(palette.ridge, snow ? "#cfe5fc" : "#44516c", haze), "#18254c", night * 0.66);
  const shore = tint(palette.shore, "#090f22", night * 0.63);
  const sun = sky?.body === "moon" ? "#d4e5ff" : palette.sun;
  const id = useId();
  return (
    <svg aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 size-full">
      <defs>
        <linearGradient id={id + "-sky"} x2="0" y2="1">
          <stop stopColor={shore} stopOpacity=".76" />
          <stop offset=".34" stopColor={color} />
          <stop offset="1" stopColor={horizon} />
        </linearGradient>
        <radialGradient id={id + "-light"}>
          <stop stopColor={sun} stopOpacity=".47" />
          <stop offset=".6" stopColor={sun} stopOpacity=".14" />
          <stop offset="1" stopColor={sun} stopOpacity="0" />
        </radialGradient>
        <linearGradient id={id + "-lake"} x2="0" y2="1">
          <stop stopColor={ridge} />
          <stop offset=".8" stopColor={shore} />
        </linearGradient>
        {sky?.fog && (
          <linearGradient id={id + "-mist"} x2="0" y2="1">
            <stop stopColor={horizon} stopOpacity="0" />
            <stop offset=".68" stopColor={horizon} stopOpacity=".78" />
            <stop offset="1" stopColor={horizon} stopOpacity="0" />
          </linearGradient>
        )}
        {sky?.fall && (
          <>
            <linearGradient id={id + "-fade"} x2="0" y2="1">
              <stop offset=".2" stopColor="white" stopOpacity="0" />
              <stop offset=".28" stopColor="white" />
              <stop offset=".79" stopColor="white" />
              <stop offset=".88" stopColor="white" stopOpacity="0" />
            </linearGradient>
            <mask id={id + "-weather"} maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">
              <rect width="200" height="200" fill={`url(#${id}-fade)`} />
            </mask>
          </>
        )}
        <path id={id + "-pine"} d="M-1 0v-3h-6v-3h2v-2h1v-2h-2v-2h2v-2h1v-2h-1v-2h1v-2h1v-3h1v-3h2v3h1v3h1v2h1v2h-1v2h1v2h2v2h-2v2h1v2h2v3H1v3Z" />
      </defs>

      <svg viewBox="0 0 200 200" preserveAspectRatio="none">
        <path fill={`url(#${id}-sky)`} d="M0 0H200V134H0Z" />
        {visibility > 0 && <circle cx={x} cy={y} r="52" fill={`url(#${id}-light)`} opacity={visibility} />}
        <Clouds sky={sky} light={sun} shade={shore} />

        {/* Les crêtes décalées laissent le centre de la vallée ouvert. */}
        <g fill={ridge}>
          <path opacity=".37" d="M0 93h10v-4h7v-4h6v-5h10v5h5v4h6v5h5v4h7v5h7v4h12v5h16v6h25v-5h9v-5h8v-4h7v-6h7v-3h6v5h6v4h7v-4h9v-5h8v-6h9v-4h8v49H0Z" />
          <path opacity=".62" d="M0 91h9v4h9v4h13v5h9v4h10v4h12v5h13v5h22v5h14v-3h10v-5h14v-4h13v-3h12v-5h8v-4h8v-5h9v-5h9v-4h6v45H0Z" />
        </g>
        <path fill={`url(#${id}-lake)`} d="M0 134H200V200H0Z" />
        <path fill={horizon} opacity=".1" d="M0 134H200V138H0Z" />
        <path transform={`translate(${x - 153} 0)`} fill={sun} opacity={0.35 * visibility} d="M147 135h13v1h-13ZM141 138h15v1h-15ZM152 141h12v1h-12ZM145 145h14v1h-14ZM150 149h6v1h-6Z" />
        <path fill={horizon} opacity=".18" d="M28 142h33v1H28ZM56 146h11v1H56ZM5 152h21v1H5ZM38 154h17v1H38ZM131 154h14v1h-14ZM160 157h14v1h-14Z" />

        <g fill={shore}>
          <g opacity=".56">
            <path d="M0 108h14v4h8v4h12v5h9v4h10v4h13v3h11v2H0ZM200 108h-12v5h-9v4h-8v6h-13v5h-14v3h-13v3h69Z" />
            <use href={`#${id}-pine`} transform="translate(29 121) scale(.74)" />
            <use href={`#${id}-pine`} transform="translate(40 125) scale(.45)" />
            <use href={`#${id}-pine`} transform="translate(170 125) scale(.53)" />
            <use href={`#${id}-pine`} transform="translate(179 120) scale(.85)" />
          </g>
          {sky?.fog && <path fill={`url(#${id}-mist)`} d="M0 48H200V163H0Z" />}
          <g opacity=".9">
            <path d="M0 122h12v5h10v5h9v4h12v3h8v2H0ZM200 125h-10v4h-8v4h-7v4h-13v2h38Z" />
            <use href={`#${id}-pine`} transform="translate(6 131) scale(1.66)" />
            <use href={`#${id}-pine`} transform="translate(22 133) scale(.96)" />
            <use href={`#${id}-pine`} transform="translate(193 130) scale(1.42)" />
          </g>
          {snow && (
            <path fill="#dbeeff" opacity=".8" d="M0 153h13v3h9v5h14v5h13v5h10v5H0ZM200 154h-15v6h-17v6h-16v4h-12v6h60Z" />
          )}
          <path d="M0 154h13v3h9v5h14v5h13v5h11v4h80v-5h12v-4h16v-6h17v-6h15v45H0Z" />
        </g>
        {sky?.fall && (
          <g mask={`url(#${id}-weather)`}>
            <Precipitation sky={sky} />
          </g>
        )}
      </svg>
      {visibility > 0 && (
        <svg x={`${x / 2 - 3}%`} y={`${y / 2 - 3}%`} width="6%" height="6%" viewBox="0 0 8 8" opacity={visibility}>
          {sky?.body === "moon" ? (
            <>
              <rect width="8" height="8" fill={sun} opacity=".24" />
              <rect x={sky.moon.side === "left" ? 0 : 8 - sky.moon.lit} width={sky.moon.lit} height="8" fill={sun} />
            </>
          ) : (
            <rect width="8" height="8" fill={sun} />
          )}
        </svg>
      )}
    </svg>
  );
}
