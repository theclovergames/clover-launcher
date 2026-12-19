import { useEffect, useState } from "react";
import { LevelBar, number, PlayerRank } from "@/components/PlayerStats";
import { api } from "@/lib/api";
import type { PlayerStats } from "@/types";

export function HomeIdentity({ playerName, profileId, loadStats = api.playerStats, onProfile }: {
  playerName: string;
  profileId?: string;
  loadStats?: () => Promise<PlayerStats>;
  onProfile: () => void;
}) {
  const [data, setData] = useState<PlayerStats | null>(null);
  useEffect(() => {
    if (!profileId) return;
    let live = true;
    loadStats().then((stats) => live && setData(stats)).catch(() => {});
    return () => { live = false; };
  }, [profileId, loadStats]);

  const level = data?.level;
  return (
    <button
      type="button"
      disabled={!profileId}
      onClick={onProfile}
      title={profileId ? "Voir mon profil" : undefined}
      className="group flex min-w-0 flex-col items-start gap-2 rounded-md text-left compact-height:gap-1"
    >
      <span className="flex max-w-full items-center gap-2.5">
        <span
          title={playerName}
          className="truncate font-display leading-tight transition-colors group-hover:text-white/80"
          style={{ fontSize: `clamp(20px, ${Math.min(5.2, 67 / Math.max(1, playerName.length))}cqw, 36px)` }}
        >
          {playerName}
        </span>
        <PlayerRank data={data} compact />
      </span>
      {level && (
        <span className="flex w-[clamp(196px,32cqw,226px)] max-w-full flex-col gap-1.5">
          <span className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
            <span className="text-[13px] font-bold">Niveau {level.level}</span>
            <span className="text-[11px] font-semibold text-white/85 tabular-nums">
              {level.needed ? `${number.format(level.into)} / ${number.format(level.needed)}` : number.format(level.totalXp)} XP
            </span>
          </span>
          <LevelBar level={level} compact />
        </span>
      )}
    </button>
  );
}
