import { useId } from "react";

import type { LandscapeSky } from "@/lib/home-weather";
import { fraction } from "@/lib/pixels";

/** Un tracé par couche, réparti sans aléatoire pour ne pas déplacer les particules au changement d’heure. */
function particles(count: number, height: number, shape: string, width = 200) {
  return Array.from({ length: count }, (_, i) => {
    const x = Math.floor(fraction(0.35 + i * 0.7548776662) * width);
    const y = Math.floor(fraction(0.15 + i * 0.569840291) * height);
    return `M${x} ${y}${shape}`;
  }).join("");
}

const stars = particles(56, 95, "h.65v.65h-.65Z");
const drops = particles(108, 200, "v4", 250);
const windblownRain = particles(148, 200, "v3", 278);
const flakes = particles(68, 200, "h1v1h-1Z", 215);

/** La clarté reste à l’horizon, derrière les nuages et les crêtes. */
function StormClouds({ shade, night }: { shade: string; night: number }) {
  const glow = useId();
  return (
    <>
      <defs>
        <radialGradient id={glow}>
          <stop stopColor="#e0e8ff" stopOpacity=".72" />
          <stop offset=".48" stopColor="#adbeed" stopOpacity=".34" />
          <stop offset="1" stopColor="#91a5e0" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="151" cy="93" rx="104" ry="56" fill={`url(#${glow})`} opacity={1 - night * 0.45} />
      <g fill={shade} className="landscape-cloud">
        <path opacity=".24" d="M-10 0H210V74H188V71H172V66H158V63H139V67H117V71H82V74H67V70H49V73H27V68H9V65H-10Z" />
        <path opacity=".38" d="M-10 0H210V57H193V54H182V50H162V53H146V50H133V54H119V58H86V54H69V56H55V62H35V59H16V55H-10Z" />
      </g>
      <path className="landscape-cloud landscape-cloud-near" fill={shade} opacity=".22" d="M-10 70H15V73H33V76H-10ZM126 75H139V73H149V76H126ZM169 81H182V78H210V82H169Z" />
    </>
  );
}

export function Clouds({ sky, light, shade }: { sky?: LandscapeSky; light: string; shade: string }) {
  if (sky?.storm) return <StormClouds shade={shade} night={sky.night} />;
  const count = sky?.clouds ?? 1;
  return (
    <>
      {sky && sky.night > 0 && sky.visibility > 0 && (
        <path d={stars} transform="translate(0 41) scale(1 .64)" fill="#e1efff" opacity={sky.night * sky.visibility * 0.72} />
      )}
      {count > 0 && (
        <g fill={light} className={sky && "landscape-cloud"}>
          <path opacity=".13" d="M-12 64h24v-3h10v-4h14v4h7v3h13v2H-12ZM125 51h9v-2h11v2h5v2h-25ZM167 72h9v-3h11v-4h25v9h-45Z" />
          <path opacity=".25" d="M27 72h14v1H27ZM51 62h11v1H51ZM135 82h18v2h-18ZM160 87h12v1h-12Z" />
        </g>
      )}
      {count >= 2 && (
        <g className="landscape-cloud landscape-cloud-near" fill={light} opacity=".22">
          <path d="M-10 41h18v-4h14v3h8v4h10v3h-50ZM130 64h14v-5h6v-4h16v3h9v3h17v4h-62ZM38 79h7v-4h12v-4h14v5h9v4H38Z" />
        </g>
      )}
      {count >= 3 && (
        <g fill={shade} opacity=".32">
          <path d="M0 0h200v52h-12v-4h-19v-5h-17v-6h-19v4h-13v-4H86v3H65v6H41v5H27v4H0Z" />
          <path d="M0 0h200v32h-12v4h-29v-7h-22v-6H98v4H65v5H44v4H10v4H0Z" />
        </g>
      )}
    </>
  );
}

/** Deux copies à une hauteur d’écart pour une boucle sans saut. */
export function Precipitation({ sky }: { sky: LandscapeSky }) {
  const id = useId();
  if (!sky.fall) return null;
  const rain = sky.fall === "rain";
  const slant = sky.storm ? -21 : rain ? -14 : -3;
  return (
    <g
      transform={`skewX(${slant})`}
      stroke={rain ? "#d4ebff" : "none"}
      strokeWidth={sky.storm ? 0.32 : 0.42}
      fill={rain ? "none" : "#f1f8ff"}
      opacity={rain ? 0.38 : 0.84}
    >
      <defs>
        <path id={id} d={sky.storm ? windblownRain : rain ? drops : flakes} />
      </defs>
      <g className="landscape-fall" style={{ animationDuration: rain ? "1.45s" : "13s" }}>
        <use href={`#${id}`} y="-200" />
        <use href={`#${id}`} />
      </g>
      {sky.heavy && (
        <g className="landscape-fall" style={{ animationDuration: rain ? "1s" : "9s" }} opacity=".75">
          <use href={`#${id}`} y="-100" />
          <use href={`#${id}`} y="100" />
          <use href={`#${id}`} y="-300" />
        </g>
      )}
    </g>
  );
}
