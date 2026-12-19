import { Download, Play, Square, X } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import type { InstallPhase, PlayState } from "@/types";

const PHASES: Record<InstallPhase, string> = {
  java: "Installation de Java",
  libraries: "Téléchargement de Minecraft",
  loader: "Préparation du jeu",
  assets: "Téléchargement des ressources",
  mods: "Installation des mods",
};

const number = new Intl.NumberFormat("fr-FR");

type Props = {
  state: PlayState;
  onPlay: () => void;
  onOpenConsole: () => void;
  /** La dalle rouge pendant la partie : « Fermer », puis « Forcer » si le jeu ne répond pas. */
  onStop?: (force: boolean) => void;
  /** Sous « Jouer » : l'instance qui sera lancée et sa version, par exemple « Clover Games · 26.2 ». */
  version: string;
  solo?: boolean;
  /** Menu des modes, serveurs et instances à droite de l’action principale. */
  picker: ReactNode;
};

function playAction({ state, onPlay, onStop, version }: Props, ratio: number) {
  switch (state.kind) {
    case "ready":
      return { label: "Jouer", Icon: Play, title: version, onClick: state.busy ? undefined : onPlay };
    case "installing":
      return { label: state.progress ? `${Math.floor(ratio * 100)} %` : "Préparation", Icon: Download, title: version };
    case "running":
      if (!onStop) return { label: "En jeu", Icon: Play, title: version };
      if (state.closing === "slow") {
        return { label: "Forcer", Icon: X, title: "Un monde solo ouvert peut perdre ses dernières minutes.", onClick: () => onStop(true) };
      }
      return {
        label: "Fermer",
        Icon: Square,
        title: "Ferme Minecraft comme par la croix de sa fenêtre : le monde ouvert est sauvegardé.",
        onClick: state.closing === "asked" ? undefined : () => onStop(false),
      };
  }
}

/** Les deux boutons partagent le même relief, mais restent indépendants au clavier. */
export function PlayButton(props: Props) {
  const { state, onOpenConsole, onStop, version, solo, picker } = props;
  const progress = state.kind === "installing" ? state.progress : undefined;
  const ratio = progress && progress.total > 0 ? Math.min(1, Math.max(0, progress.done / progress.total)) : 0;
  const { label, Icon, title, onClick } = playAction(props, ratio);

  return (
    <div className="flex w-full min-w-0 flex-col items-center gap-2.5">
      <div className={cn("play-slab", state.kind === "running" && onStop && "play-slab-stop")}>
        <button
          type="button"
          className="relative flex min-w-0 flex-1 items-center justify-center gap-3.5 overflow-hidden px-3"
          disabled={!onClick}
          onClick={onClick}
          title={solo && state.kind === "ready" ? `${version} · Ne rejoint pas automatiquement Clover Games` : title}
        >
          {progress && <span className="play-slab-fill" style={{ transform: `scaleX(${ratio})` }} aria-hidden />}
          <Icon
            className={cn("relative size-6 shrink-0", (Icon === Play || Icon === Square) && "fill-current")}
            strokeWidth={2.5}
            aria-hidden
          />
          <span className="relative flex min-w-0 flex-col items-start gap-0.5">
            <span className="flex items-center gap-2">
              <span className={cn("font-display", state.kind === "installing" && !progress ? "text-[21px]" : "text-[30px]", "leading-none")}>{label}</span>
              {solo && <span className="rounded-md bg-black/10 px-1.5 py-0.5 text-[11px] leading-tight font-bold">Solo</span>}
            </span>
            {version && <span className="max-w-full truncate text-xs leading-tight font-bold">{version}</span>}
          </span>
        </button>
        {picker}
      </div>

      <p className="relative min-h-4 text-center text-xs font-semibold text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.7)]" aria-live="polite">
        {state.kind === "installing" && progress && (
          <>
            {PHASES[progress.phase]} · <span className="font-pixel text-[11px]">{number.format(progress.done)}/{number.format(progress.total)}</span>
          </>
        )}
        {state.kind === "running" && state.closing === "asked" && "Fermeture de Minecraft…"}
        {state.kind === "running" && state.closing === "slow" && "Minecraft ne répond pas : « Forcer » le ferme tout de suite."}
        {state.kind === "running" && !state.closing && (
          <>
            Minecraft est ouvert.{" "}
            <button type="button" onClick={onOpenConsole} className="font-bold text-accent underline-offset-2 hover:underline">
              Voir la console
            </button>
          </>
        )}
        {state.kind === "ready" && state.error && <span className="text-error">{state.error}</span>}
      </p>
    </div>
  );
}
