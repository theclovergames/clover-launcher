import { Award, Clock, Flag, Flame, type LucideIcon, PenLine, Share2, Shirt, Trophy, Vote, X } from "lucide-react";

import { CharacterStage } from "@/components/CharacterColumn";
import { LevelBar, longDate, type Mode, number, pixel, place, PlayerRank, Skeleton } from "@/components/PlayerStats";
import { primaryButton, secondaryButton } from "@/lib/buttons";
import { ownedCapeText } from "@/lib/capes";
import { ago, findMode } from "@/lib/friends";
import { formatDuration } from "@/lib/play-history";
import { cn } from "@/lib/utils";
import type { PlayerStats, Profile, SkinLook } from "@/types";

export type ProfilePreview = { kind: "cape"; id: string } | { kind: "front" };

type Props = {
  preview?: ProfilePreview;
  onResetPreview: () => void;
  profile: Profile;
  look: SkinLook;
  animateSkin?: boolean;
  skinCount: number;
  modes: Mode[];
  data: PlayerStats | null;
  loading: boolean;
  createdAt: string | null;
  onRename: () => void;
  onOpenSkins: () => void;
  onShare: () => void;
};

function Level({ level }: { level: NonNullable<PlayerStats["level"]> }) {
  const { into, needed, rank } = level;
  const xp = `${number.format(into)} / ${number.format(needed)} XP`;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <span className="font-display text-xl leading-none">Niveau {level.level}</span>
        {rank !== null && (
          <span className="flex items-center gap-1.5 text-xs font-bold text-accent">
            <Trophy aria-hidden className="size-3.5" />
            {place(rank)} du réseau
          </span>
        )}
      </div>
      <LevelBar level={level} />
      <span className="text-xs font-medium text-muted-foreground tabular-nums">{needed > 0 ? xp : `${number.format(level.totalXp)} XP`}</span>
    </div>
  );
}

function Stat({ icon: Icon, tone, label, value, detail }: { icon: LucideIcon; tone: string; label: string; value: string; detail?: string }) {
  return (
    <div title={detail} className="flex min-w-0 flex-col gap-1.5 px-4 py-3 @max-[930px]:px-2">
      <dt className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground">
        <Icon aria-hidden className={cn("size-4 shrink-0", tone)} />
        {label}
      </dt>
      <dd className={cn("font-display leading-none wrap-anywhere", value.length > 10 ? "text-lg" : "text-[26px]")}>
        {value}
        {detail && <span className="sr-only">, {detail}</span>}
      </dd>
    </div>
  );
}

export function ProfileHeader({ preview, onResetPreview, profile, look, animateSkin, skinCount, modes, data, loading, createdAt, onRename, onOpenSkins, onShare }: Props) {
  const { presence, level, playtime, achievements, votes, streak } = data ?? {};
  const serverName = (id: string) => findMode(modes, id)?.name ?? id;
  // L’essai reste local au portrait. La carte partagée utilise toujours le skin et la cape équipés.
  const trial = preview?.kind === "cape" ? profile.capes?.find((cape) => cape.id === preview.id) : null;
  const shown = trial ? { ...look, cape: { id: trial.id, name: trial.name, texture: trial.url } } : look;
  const capeCount = profile.capes?.length ?? 0;
  return (
    <header className="relative grid grid-cols-[21%_minmax(0,1fr)_32%] items-center gap-4 border-b border-border bg-[radial-gradient(ellipse_42%_130%_at_12%_55%,color-mix(in_srgb,var(--primary)_22%,transparent),transparent)] pr-(--page-x) @max-[820px]:grid-cols-[26%_1fr] @max-[820px]:gap-y-0">
      <div className="relative flex h-[clamp(230px,30vh,300px)] min-w-0 flex-col justify-center short:h-[214px]">
        <svg aria-hidden viewBox="0 0 200 240" className="pointer-events-none absolute inset-0 size-full text-primary/50" fill="currentColor">
          <path d="M-2-8h4v6h6v4H2v6h-4V2h-6v-4h6Z" transform="translate(40 73)" />
          <path d="M159 156h3v5h5v3h-5v5h-3v-5h-5v-3h5Z M149 52h5v5h-5z M49 181h5v5h-5z M27 126h3v3h-3z M174 87h4v4h-4z" opacity=".65" />
        </svg>
        {look.texture ? (
          <CharacterStage look={shown} animate={animateSkin} preview={preview} recenter={false} />
        ) : (
          <Shirt aria-label="Skin indisponible" className="mx-auto size-14 text-muted-foreground" />
        )}
      </div>
      <div className="flex min-w-0 max-w-[500px] flex-col gap-4 py-4 short:gap-3">
        <div className="flex flex-col gap-1.5">
          <div className="@container flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1
              className="font-display leading-none wrap-anywhere"
              style={{ fontSize: `min(clamp(30px, 3vw, 42px), ${100 / Math.max(1, profile.name.length)}cqw)` }}
            >
              {profile.name}
            </h1>
            <PlayerRank data={data} />
            <button
              type="button"
              onClick={onRename}
              aria-label="Changer de pseudo"
              title="Changer de pseudo"
              className="grid size-8 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-white/[0.06] hover:text-foreground"
            >
              <PenLine className="size-4" aria-hidden />
            </button>
          </div>
          <div className="flex items-center gap-2 text-[13px] text-muted-foreground wrap-anywhere">
            {trial ? (
              <button type="button" onClick={onResetPreview} className="flex items-center gap-2 font-semibold text-primary hover:underline" title="Terminer l’essai">
                Essai de la cape {ownedCapeText(trial.name).name}
                <X className="size-4 shrink-0" aria-label="Terminer l’essai" />
              </button>
            ) : presence?.online || presence?.lastSeen ? (
              <>
                <span aria-hidden className={cn("size-2 shrink-0 rounded-full", presence.online ? "bg-primary" : "bg-muted-foreground/70")} />
                {presence.online
                  ? `En ligne sur ${serverName(presence.online)}`
                  : `Vu ${ago(presence.lastSeen!)}${presence.lastServer ? ` sur ${serverName(presence.lastServer)}` : ""}`}
              </>
            ) : loading ? (
              <Skeleton className="h-4 w-40" />
            ) : createdAt ? (
              `Sur Minecraft depuis le ${longDate.format(new Date(createdAt))}`
            ) : (
              "Compte Minecraft"
            )}
          </div>
        </div>
        {loading ? <Skeleton className="h-14" /> : level && <Level level={level} />}
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={onOpenSkins} className={cn(secondaryButton, "px-3")}>
            <Shirt className="size-4" aria-hidden />
            Modifier le skin
          </button>
          <button type="button" onClick={onShare} disabled={!look.texture} className={cn(primaryButton, "px-3")}>
            <Share2 className="size-4" aria-hidden />
            Partager ma carte
          </button>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-y-2 border-l border-border pl-4 @max-[930px]:pl-2 @max-[820px]:col-span-2 @max-[820px]:grid-flow-col @max-[820px]:auto-cols-fr @max-[820px]:grid-cols-none @max-[820px]:border-t @max-[820px]:border-l-0 @max-[820px]:pl-4">
        {loading ? (
          <div className="col-span-full">
            <dt className="sr-only">Statistiques</dt>
            <dd>
              <Skeleton className="h-32 @max-[820px]:h-16" />
            </dd>
          </div>
        ) : (
          <>
            {playtime && <Stat icon={Clock} tone="text-primary" label="Temps de jeu" value={formatDuration(playtime.total)} detail="Sur Clover Games, hors inactivité" />}
            {streak && (
              <Stat
                icon={Flame}
                tone="text-[color:var(--copper)]"
                label="Série"
                value={`${streak.current} jour${streak.current > 1 ? "s" : ""}`}
                detail={`Record de connexion de ${streak.best} jours`}
              />
            )}
            {achievements && (
              <Stat
                icon={Award}
                tone="text-accent"
                label="Succès"
                value={`${achievements.unlocked} / ${achievements.total}`}
                detail={`${number.format(achievements.points)} points`}
              />
            )}
            {votes && (
              <Stat
                icon={Vote}
                tone="text-[color:var(--diamond)]"
                label="Votes"
                value={pixel(votes.total)}
                detail={`${number.format(votes.total)} au total, ${number.format(votes.month)} ce mois-ci`}
              />
            )}
            {!playtime && !streak && !achievements && !votes && (
              <>
                <Stat icon={Shirt} tone="text-primary" label="Mes skins" value={number.format(skinCount)} />
                <Stat icon={Flag} tone="text-accent" label="Mes capes" value={number.format(capeCount)} />
              </>
            )}
          </>
        )}
      </dl>
    </header>
  );
}
