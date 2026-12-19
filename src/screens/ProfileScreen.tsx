import { Activity, Award, Clock, Gamepad2, CalendarDays, Flag, ArrowRight, ArrowUpRight, Check, CircleAlert, Copy, Play, RotateCcw, UserRound, Users } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { ActivityHeatmap } from "@/components/ActivityHeatmap";
import { ProfileHeader, type ProfilePreview } from "@/components/ProfileHeader";
import coinsIcon from "@/assets/icons/coins.png";
import creditsIcon from "@/assets/icons/credits.png";
import { longDate, type Mode, ModeTiles, ModeTilesSkeleton, number, Playtime, RecentAchievements, Section, Skeleton, useModeTiles } from "@/components/PlayerStats";
import { type CardData, cardFacts, ProfileCardDialog } from "@/components/ProfileCard";
import { FriendRow } from "@/components/FriendRow";
import { CapeFront } from "@/components/SkinFront";
import { Tabs } from "@/components/Tabs";
import { api } from "@/lib/api";
import { shownStatus } from "@/lib/availability";
import { secondaryButton } from "@/lib/buttons";
import { ownedCapeText, textureHash } from "@/lib/capes";
import { findMode } from "@/lib/friends";
import { locatorBarColor } from "@/lib/locator";
import { modeArt } from "@/lib/mode-art";
import { rankLabel } from "@/lib/ranks";
import { SITE_URL } from "@/lib/site";
import { cn, fold } from "@/lib/utils";
import type { CatalogueCape, PlaySession, PlayerStats, Profile, SkinLook } from "@/types";

/** Une cape que moins de joueurs recensés possèdent est marquée rare. */
const RARE_BELOW = 10_000;

type ProfileView = "overview" | "activity" | "collection" | "account";

type Props = {
  profile: Profile;
  look: SkinLook;
  animateSkin?: boolean;
  /** Parties de toutes les instances ; `null` pendant la lecture. */
  sessions: PlaySession[] | null;
  skinCount: number;
  /** Modes du manifeste : nom, illustration et Quick Play. */
  modes: Mode[];
  /** Jeu en préparation ou déjà lancé : « Jouer » ne lance rien. */
  playBusy: boolean;
  onPlay: (mode?: string) => void;
  onRename: () => void;
  onOpenSkins: () => void;
  /** Rejoint le serveur qu'un ami ouvre aux amis, par son code d'invitation. */
  onJoinFriend?: (code: string) => void;
  /** Ouvre la conversation avec un ami (page Messages). */
  onWrite?: (friend: string) => void;
  /** Ouvre le profil d'un ami. */
  onOpenPlayer?: (name: string) => void;
  onOpenLink: (url: string) => void;
  /** Sources de données, remplacées par des exemples sur la planche. */
  services?: Pick<typeof api, "playerStats" | "nameChangeInfo" | "discoverCapes" | "savePng">;
};

/** Le bandeau d’identité reste commun aux quatre vues du compte actif. */
export function ProfileScreen({
  profile,
  look,
  animateSkin,
  sessions,
  skinCount,
  modes,
  playBusy,
  onPlay,
  onJoinFriend,
  onRename,
  onOpenSkins,
  onWrite,
  onOpenPlayer,
  onOpenLink,
  services = api,
}: Props) {
  const [stats, setStats] = useState<{ uuid: string; data: PlayerStats } | { uuid: string; error: string } | null>(null);
  const [retry, setRetry] = useState(0);
  const [createdAt, setCreatedAt] = useState<string | null>(null);
  const [catalogue, setCatalogue] = useState<CatalogueCape[] | null>(null);
  const page = useRef<HTMLElement>(null);
  const [preview, setPreview] = useState<ProfilePreview>();
  const [view, setView] = useState<ProfileView>("overview");
  const [copied, setCopied] = useState(false);
  const [card, setCard] = useState<CardData | null>(null);
  const uuid = profile.uuid;

  const changeView = (next: ProfileView) => {
    if (preview?.kind === "cape") setPreview({ kind: "front" });
    setView(next);
    page.current?.scrollTo({ top: 0 });
  };

  // Un changement de compte peut précéder la réponse du site.
  useEffect(() => {
    let active = true;
    setStats(null);
    services
      .playerStats()
      .then((data) => active && setStats({ uuid, data }))
      .catch((reason) => active && setStats({ uuid, error: String(reason) }));
    return () => {
      active = false;
    };
  }, [services, uuid, retry]);

  useEffect(() => {
    let active = true;
    setCreatedAt(null);
    services
      .nameChangeInfo()
      .then((info) => active && setCreatedAt(info.createdAt ?? null))
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [services, uuid]);

  useEffect(() => {
    services
      .discoverCapes()
      .then(setCatalogue)
      .catch(() => {});
  }, [services]);

  const current = stats?.uuid === uuid ? stats : null;
  const data = current && "data" in current ? current.data : null;
  const error = current && "error" in current ? current.error : null;
  const loading = current === null;
  const color = locatorBarColor(uuid);
  const modeInfo = (id: string) => findMode(modes, id);
  const played = data?.modes ?? [];
  const newcomer = data !== null && !data.presence && !data.level && !data.playtime && played.length === 0;
  const capes = profile.capes ?? [];
  const owners = (url: string) => catalogue?.find((cape) => cape.hashes.includes(textureHash(url)))?.owners ?? null;
  const { tiles, selected, pick } = useModeTiles(data, modes);
  // Autre compte : le mode choisi repart du meilleur classement.
  useEffect(() => {
    pick(null);
    setPreview(undefined);
    setCard(null);
    setCopied(false);
    setView("overview");
  }, [uuid, pick]);

  const friends = data?.friends ?? null;
  const onlineFriends = friends?.filter((friend) => shownStatus(friend)).length ?? 0;

  /** Meilleur classement parmi les modes, pour la carte. */
  const bestRank =
    played
      .filter((mode) => mode.rank !== null)
      .sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0))
      .map((mode) => ({ rank: mode.rank!, mode: modeInfo(mode.id)?.name ?? mode.id }))[0] ?? null;
  /** Mode le plus joué qui a une illustration (le Lobby n'en est pas un), pour la carte. */
  const favoriteMode =
    [...(data?.playtime?.servers ?? [])]
      .sort((a, b) => b.seconds - a.seconds)
      .map((server) => modeInfo(server.id))
      .find((mode) => mode && fold(mode.id) !== "lobby" && modeArt(mode.id, mode.icon)) ?? null;
  const share = () =>
    setCard({
      name: profile.name,
      texture: look.texture,
      model: look.model,
      cape: look.cape?.texture ?? null,
      rank: rankLabel(data),
      level: data?.level ?? null,
      since: data?.presence?.firstSeen ?? null,
      favorite: favoriteMode && {
        name: favoriteMode.name,
        art: [...new Set([modeArt(favoriteMode.id, favoriteMode.icon), modeArt(favoriteMode.id, null)])].filter((url): url is string => url !== null),
      },
      facts: cardFacts({
        playtime: data?.playtime?.total ?? null,
        bestRank,
        votes: data?.votes?.total ?? null,
        streak: data?.streak?.current ?? null,
        achievements: data?.achievements ?? null,
      }),
    });

  const copyUuid = () => {
    navigator.clipboard.writeText(uuid).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1600);
      },
      () => {},
    );
  };

  return (
    <main ref={page} className="@container scroll-pt-20 flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto [&>*]:shrink-0">
      <ProfileHeader
        preview={preview}
        onResetPreview={() => setPreview({ kind: "front" })}
        profile={profile}
        look={look}
        animateSkin={animateSkin}
        skinCount={skinCount}
        modes={modes}
        data={data}
        loading={loading}
        createdAt={createdAt}
        onRename={onRename}
        onOpenSkins={onOpenSkins}
        onShare={share}
      />
      <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-border bg-background px-(--page-x) py-3 short:py-2">
        <Tabs<ProfileView>
          label="Mon profil"
          value={view}
          onChange={changeView}
          className="max-[960px]:[&_button>svg]:hidden max-[960px]:[&_button]:px-2"
          items={[
            { id: "overview", label: "Aperçu", Icon: Gamepad2 },
            { id: "activity", label: "Activité", Icon: Activity },
            { id: "collection", label: "Collection", Icon: Award },
            { id: "account", label: "Compte", Icon: UserRound },
          ]}
        />
        {data?.presence?.firstSeen && (
          <span className="flex items-center gap-2 text-xs text-muted-foreground @max-[790px]:hidden">
            <CalendarDays className="size-4" aria-hidden />
            Sur Clover depuis le {longDate.format(new Date(data.presence.firstSeen))}
          </span>
        )}
      </div>

      <div key={view} className="flex flex-col gap-6 px-(--page-x) pt-5 pb-8 short:pt-3">
        {error && (
          <div role="alert" className="flex items-center gap-2.5 rounded-lg border border-error/25 bg-error/[0.07] px-3 py-2 text-sm text-error">
            <CircleAlert className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 wrap-anywhere">Statistiques Clover Games indisponibles. {error}</span>
            <button type="button" onClick={() => setRetry((count) => count + 1)} className="flex shrink-0 items-center gap-1 font-semibold underline-offset-2 hover:underline">
              <RotateCcw className="size-3.5" aria-hidden />
              Réessayer
            </button>
          </div>
        )}

        {view === "overview" && !error && (
          <>
            {newcomer && (
              <div className="flex items-center gap-4 rounded-lg border border-primary/25 bg-primary/[0.07] px-4 py-3.5">
                <span className="min-w-0 flex-1 text-sm">
                  <span className="font-bold">Tu n'as pas encore joué sur Clover Games.</span> Ton niveau et ton temps de jeu apparaîtront ici dès ta première partie.
                </span>
                {/* Avec des modes, le détail du mode choisi porte déjà « Jouer ». */}
                {tiles.length === 0 && (
                  <button type="button" disabled={playBusy} onClick={() => onPlay()} className={cn(secondaryButton, "shrink-0")}>
                    <Play className="size-4 fill-current" aria-hidden />
                    Jouer
                  </button>
                )}
              </div>
            )}

            <div className={cn("grid items-start gap-6", (loading || (tiles.length > 0 && friends)) && "@min-[940px]:grid-cols-[minmax(0,1fr)_minmax(310px,33%)]")}>
              {(loading || tiles.length > 0) && (
                <Section icon={Gamepad2} title="Modes de jeu" className="short:gap-2">
                  {loading ? <ModeTilesSkeleton /> : <ModeTiles tiles={tiles} selected={selected} onPick={pick} own playBusy={playBusy} onPlay={onPlay} />}
                </Section>
              )}

              {data && !newcomer && tiles.length === 0 && <p className="panel p-4 text-sm text-muted-foreground">Aucun mode de jeu à afficher pour le moment.</p>}

              {(loading || friends) && (
                <Section
                  icon={Users}
                  title="Amis"
                  aside={
                    friends &&
                    friends.length > 0 && (
                      <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        {onlineFriends > 0 ? `${onlineFriends} en ligne sur ${friends.length}` : `${friends.length} ami${friends.length > 1 ? "s" : ""}`}
                      </span>
                    )
                  }
                >
                  {loading ? (
                    <div className="flex flex-col gap-2">
                      {[0, 1, 2].map((index) => (
                        <Skeleton key={index} className="h-[52px]" />
                      ))}
                    </div>
                  ) : (
                    <div className="panel p-2">
                      <ul className="grid grid-cols-[repeat(auto-fit,minmax(min(350px,100%),1fr))] gap-x-2">
                        {friends?.map((friend) => (
                          <FriendRow
                            key={friend.uuid}
                            friend={friend}
                            mode={friend.server ? modeInfo(friend.server) : undefined}
                            playBusy={playBusy}
                            onJoin={(mode) => onPlay(mode)}
                            onJoinHosting={onJoinFriend}
                            onWrite={onWrite && (() => onWrite(friend.uuid))}
                            onOpen={onOpenPlayer && (() => onOpenPlayer(friend.name))}
                          />
                        ))}
                      </ul>
                      {!friends?.length && <p className="px-3 py-4 text-sm text-muted-foreground">Ajoute des amis depuis le classement, les messages ou en jeu avec /amis.</p>}
                    </div>
                  )}
                </Section>
              )}
            </div>
          </>
        )}

        {(view === "activity" || (view === "overview" && error)) && (
          <div className={cn("grid items-start gap-6", (loading || data?.playtime) && "@min-[930px]:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]")}>
            {(loading || data?.playtime) && (
              <Section icon={Clock} title="Temps sur Clover Games">
                {loading ? (
                  <Skeleton className="h-[176px]" />
                ) : (
                  data?.playtime && (
                    <div className="panel p-4">
                      <Playtime playtime={data.playtime} modes={modes} selected={selected} />
                    </div>
                  )
                )}
              </Section>
            )}
            <Section icon={Activity} title="Activité dans le launcher">
              <div className="panel p-4">{sessions === null ? <Skeleton className="h-[160px]" /> : <ActivityHeatmap sessions={sessions} />}</div>
            </Section>
          </div>
        )}

        {view === "collection" && (
          <div className="grid items-start gap-6 @min-[900px]:grid-cols-[minmax(0,3fr)_minmax(310px,2fr)]">
            <Section
              icon={Flag}
              title={`Mes capes (${capes.length})`}
              aside={
                <button type="button" onClick={onOpenSkins} className="flex items-center gap-1 text-xs font-semibold text-muted-foreground transition-colors hover:text-foreground">
                  {skinCount} skin{skinCount > 1 ? "s" : ""} dans ma collection
                  <ArrowRight className="size-3.5" aria-hidden />
                </button>
              }
            >
              {capes.length === 0 ? (
                <p className="text-sm text-muted-foreground">Ce compte ne possède aucune cape.</p>
              ) : (
                <ul className="grid grid-cols-[repeat(auto-fill,minmax(106px,1fr))] gap-2">
                  {capes.map((cape) => {
                    const selectedCape = preview?.kind === "cape" && preview.id === cape.id;
                    const count = owners(cape.url);
                    const { name } = ownedCapeText(cape.name);
                    return (
                      <li key={cape.id}>
                        <button
                          type="button"
                          disabled={!look.texture}
                          aria-pressed={selectedCape}
                          aria-label={`${selectedCape ? "Terminer l’essai de" : "Essayer"} la cape ${name}${cape.active ? ", portée" : ""}`}
                          onClick={() => {
                            setPreview(selectedCape ? { kind: "front" } : { kind: "cape", id: cape.id });
                            page.current?.scrollTo({ top: 0 });
                          }}
                          title={count === null ? `Essayer la cape ${name}` : `${name} · ${number.format(count)} propriétaires recensés`}
                          className={cn(
                            "panel relative flex size-full flex-col items-center gap-2 px-1 pt-6 pb-3 transition-colors hover:bg-card-hover",
                            selectedCape && "border-primary bg-selection ring-1 ring-primary",
                          )}
                        >
                          {count !== null && count < RARE_BELOW && (
                            <span className="absolute top-1 left-1 rounded bg-[color:var(--amethyst)]/10 px-1 text-[10px] font-bold tracking-wide text-[color:var(--amethyst)] uppercase">
                              Rare
                            </span>
                          )}
                          {cape.active && <Check className="absolute top-1.5 right-1.5 size-3.5 text-primary" strokeWidth={3} aria-label="Portée" />}
                          <CapeFront texture={cape.url} scale={4} />
                          <span className="w-full text-center text-xs font-semibold wrap-anywhere">{name}</span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </Section>

            <Section icon={Award} title="Succès">
              {loading ? (
                <Skeleton className="h-[120px]" />
              ) : data?.achievements ? (
                <>
                  {data.achievements.total > 0 && (
                    <div className="panel flex flex-col gap-2 p-3">
                      <div className="flex justify-between gap-2 text-xs font-semibold">
                        <span>
                          {data.achievements.unlocked} / {data.achievements.total} débloqués
                        </span>
                        <span className="text-muted-foreground">{number.format(data.achievements.points)} points</span>
                      </div>
                      <div
                        role="progressbar"
                        aria-label="Succès débloqués"
                        aria-valuenow={data.achievements.unlocked}
                        aria-valuemax={data.achievements.total}
                        className="h-2 overflow-hidden rounded-full bg-white/10"
                      >
                        <div className="h-full rounded-full bg-primary" style={{ width: `${(data.achievements.unlocked / data.achievements.total) * 100}%` }} />
                      </div>
                    </div>
                  )}
                  <RecentAchievements achievements={data.achievements} />
                </>
              ) : data && !data.linked ? (
                <div className="flex flex-col items-start gap-2 text-sm text-muted-foreground">
                  Lie ton compte Minecraft à ton compte du site pour voir tes succès et ton grade.
                  <button type="button" onClick={() => onOpenLink(`${SITE_URL}/profile`)} className={secondaryButton}>
                    Lier sur le site
                    <ArrowUpRight className="size-4" aria-hidden />
                  </button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">Succès indisponibles pour le moment.</p>
              )}
            </Section>
          </div>
        )}

        {view === "account" && (
          <Section
            icon={UserRound}
            title="Compte Minecraft"
            aside={
              <button type="button" onClick={() => onOpenLink(`${SITE_URL}/player/${encodeURIComponent(profile.name)}`)} className={secondaryButton}>
                Voir sur le site
                <ArrowUpRight className="size-4" aria-hidden />
              </button>
            }
          >
            <dl className="panel divide-y divide-border px-4 text-[13px] [&>div]:flex [&>div]:flex-wrap [&>div]:items-center [&>div]:justify-between [&>div]:gap-2 [&>div]:py-3.5">
              {(data?.credits != null || data?.coins != null) && (
                <div>
                  <dt className="text-muted-foreground">Solde Clover Games</dt>
                  <dd className="flex flex-wrap gap-4 font-semibold tabular-nums">
                    {data.credits !== null && (
                      <span className="flex items-center gap-2">
                        <img alt="" src={creditsIcon} className="pixelated size-5" />
                        {number.format(data.credits)} crédits
                      </span>
                    )}
                    {data.coins !== null && (
                      <span className="flex items-center gap-2">
                        <img alt="" src={coinsIcon} className="pixelated size-5" />
                        {number.format(data.coins)} pièces
                      </span>
                    )}
                  </dd>
                </div>
              )}
              {data?.presence?.firstSeen && (
                <div>
                  <dt className="text-muted-foreground">Sur Clover Games depuis le</dt>
                  <dd className="font-semibold">{longDate.format(new Date(data.presence.firstSeen))}</dd>
                </div>
              )}
              {createdAt && (
                <div>
                  <dt className="text-muted-foreground">Compte Minecraft créé le</dt>
                  <dd className="font-semibold">{longDate.format(new Date(createdAt))}</dd>
                </div>
              )}
              {color && (
                <div title="Couleur de ton point sur la barre de localisation, en jeu">
                  <dt className="text-muted-foreground">Barre de localisation</dt>
                  <dd className="flex items-center gap-1.5 font-semibold">
                    <span aria-hidden className="size-3 rounded-full border border-black/60" style={{ backgroundColor: color }} />
                    {color}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-muted-foreground">UUID</dt>
                <dd className="min-w-0" aria-live="polite">
                  <button
                    type="button"
                    onClick={copyUuid}
                    title="Copier l'UUID"
                    aria-label={copied ? "UUID copié" : `Copier l'UUID ${uuid}`}
                    className="flex items-center gap-1.5 rounded-md px-1.5 py-1 font-mono text-xs break-all transition-colors hover:bg-white/[0.04] hover:text-primary"
                  >
                    {copied ? <Check className="size-3.5 shrink-0 text-primary" aria-hidden /> : <Copy className="size-3.5 shrink-0" aria-hidden />}
                    {copied ? "UUID copié" : uuid}
                  </button>
                </dd>
              </div>
            </dl>
          </Section>
        )}
      </div>

      <ProfileCardDialog data={card} link={`${SITE_URL}/player/${encodeURIComponent(profile.name)}`} onOpenChange={(open) => !open && setCard(null)} onSave={services.savePng} />
    </main>
  );
}
