import { useId } from "react";

import { SCENES, type Scene } from "@/lib/appearance";

/** Paysage de jour, derrière les articles à la une sans illustration. */
export function HomeLandscape({ scene }: { scene: Scene }) {
  const { color, horizon, ridge, shore, sun } = SCENES[scene];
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
        <path id={id + "-pine"} d="M-1 0v-3h-6v-3h2v-2h1v-2h-2v-2h2v-2h1v-2h-1v-2h1v-2h1v-3h1v-3h2v3h1v3h1v2h1v2h-1v2h1v2h2v2h-2v2h1v2h2v3H1v3Z" />
      </defs>

      <svg viewBox="0 0 200 200" preserveAspectRatio="none">
        <path fill={`url(#${id}-sky)`} d="M0 0H200V134H0Z" />
        <circle cx="153" cy="79" r="52" fill={`url(#${id}-light)`} />
        <g fill={sun}>
          <path opacity=".13" d="M-12 64h24v-3h10v-4h14v4h7v3h13v2H-12ZM125 51h9v-2h11v2h5v2h-25ZM167 72h9v-3h11v-4h25v9h-45Z" />
          <path opacity=".25" d="M27 72h14v1H27ZM51 62h11v1H51ZM135 82h18v2h-18ZM160 87h12v1h-12Z" />
        </g>

        {/* Les crêtes décalées laissent le centre de la vallée ouvert. */}
        <g fill={ridge}>
          <path opacity=".37" d="M0 93h10v-4h7v-4h6v-5h10v5h5v4h6v5h5v4h7v5h7v4h12v5h16v6h25v-5h9v-5h8v-4h7v-6h7v-3h6v5h6v4h7v-4h9v-5h8v-6h9v-4h8v49H0Z" />
          <path opacity=".62" d="M0 91h9v4h9v4h13v5h9v4h10v4h12v5h13v5h22v5h14v-3h10v-5h14v-4h13v-3h12v-5h8v-4h8v-5h9v-5h9v-4h6v45H0Z" />
        </g>
        <path fill={`url(#${id}-lake)`} d="M0 134H200V200H0Z" />
        <path fill={horizon} opacity=".1" d="M0 134H200V138H0Z" />
        <path fill={sun} opacity=".35" d="M147 135h13v1h-13ZM141 138h15v1h-15ZM152 141h12v1h-12ZM145 145h14v1h-14ZM150 149h6v1h-6Z" />
        <path fill={horizon} opacity=".18" d="M28 142h33v1H28ZM56 146h11v1H56ZM5 152h21v1H5ZM38 154h17v1H38ZM131 154h14v1h-14ZM160 157h14v1h-14Z" />

        <g fill={shore}>
          <g opacity=".56">
            <path d="M0 108h14v4h8v4h12v5h9v4h10v4h13v3h11v2H0ZM200 108h-12v5h-9v4h-8v6h-13v5h-14v3h-13v3h69Z" />
            <use href={`#${id}-pine`} transform="translate(29 121) scale(.74)" />
            <use href={`#${id}-pine`} transform="translate(40 125) scale(.45)" />
            <use href={`#${id}-pine`} transform="translate(170 125) scale(.53)" />
            <use href={`#${id}-pine`} transform="translate(179 120) scale(.85)" />
          </g>
          <g opacity=".9">
            <path d="M0 122h12v5h10v5h9v4h12v3h8v2H0ZM200 125h-10v4h-8v4h-7v4h-13v2h38Z" />
            <use href={`#${id}-pine`} transform="translate(6 131) scale(1.66)" />
            <use href={`#${id}-pine`} transform="translate(22 133) scale(.96)" />
            <use href={`#${id}-pine`} transform="translate(193 130) scale(1.42)" />
          </g>
          <path d="M0 154h13v3h9v5h14v5h13v5h11v4h80v-5h12v-4h16v-6h17v-6h15v45H0Z" />
        </g>
      </svg>
      <rect x="73.5%" y="36.5%" width="6%" height="6%" fill={sun} />
    </svg>
  );
}
