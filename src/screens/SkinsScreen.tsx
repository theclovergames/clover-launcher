import { Ellipsis, Flag, Images, Library, ArrowRight, BookmarkPlus, Check, CircleAlert, CircleCheck, Download, MoveHorizontal, MoveVertical, Pencil, Plus, Shirt, Trash2, Undo2, X } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { useEffect, useRef, useState } from "react";

import { usePageVisible } from "@/components/PageLayer";
import { PageHeader, SectionTitle } from "@/components/Page";
import { CharacterColumn } from "@/components/CharacterColumn";
import { SearchField } from "@/components/SearchField";
import { CapeFront } from "@/components/SkinFront";
import { SkinPose } from "@/components/SkinPose";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Tabs } from "@/components/Tabs";
import { primaryButton } from "@/lib/buttons";
import { ownedCapeText } from "@/lib/capes";
import type { PreviewAction } from "@/lib/skin-preview";
import { cn } from "@/lib/utils";
import { CapeDialog, ModelDialog } from "@/screens/Dialogs";
import { SkinGallery, type Trial } from "@/screens/SkinGallery";
import type { Cape, SavedSkin, SkinLook, SkinModel } from "@/types";

/** Application en cours, erreur, ou action faite (annulable si `undo`). */
export type SkinStatus = { kind: "busy" | "error" | "done"; message: string; undo?: () => void };

/** Les actions du compte indiquent leur succès. La planche locale répond immédiatement. */
type WearResult = Promise<boolean> | void;

type Props = {
  playerName: string;
  look: SkinLook;
  saved: SavedSkin[];
  activeId: string | null;
  /** Porte un skin de la bibliothèque ; avec `cape`, la cape choisie en même temps (`null` : sans cape). */
  onSelect: (skin: SavedSkin, cape?: Cape | null) => WearResult;
  onAddFile: (file: File) => void;
  onRename: (skin: SavedSkin, name: string) => void;
  /** Retire un skin de la bibliothèque locale, sans toucher au skin porté. */
  onRemove: (skin: SavedSkin) => void;
  /** Change les bras du skin porté sur le compte, une fois confirmé. */
  onWornModel: (model: SkinModel) => void;
  /** Bras d'un skin de la bibliothèque, choisis pendant son essai. */
  onSkinModel: (skin: SavedSkin, model: SkinModel) => void;
  /** Capes possédées par le compte. */
  capes: Cape[];
  /** Skin de la Découverte ou du compte : ajouté à la bibliothèque, porté seulement si `wear`, avec `cape` comme `onSelect`. */
  onRemoteSkin: (skin: { texture: string; model: SkinModel; name: string }, wear: boolean, cape?: Cape | null) => WearResult;
  /** Porte une cape du compte, ou l'enlève (`null`), une fois confirmé. */
  onWearCape: (cape: Cape | null) => WearResult;
  /** Enregistre un skin en .png là où le joueur le choisit. */
  onExport: (skin: { texture: string; name: string }) => void;
  status?: SkinStatus | null;
  onDismissStatus: () => void;
  animateSkin?: boolean;
};

/** Cadre de sélection de la barre d'inventaire, repris pour le skin essayé. */
const selectedFrame = "outline-[3px] outline-offset-2 outline-foreground [outline-style:solid]";
const iconButton = "grid size-8 shrink-0 place-items-center rounded-md bg-black/45 text-white/85 hover:bg-black/70 hover:text-white disabled:opacity-50";
/** Au-delà, un champ permet de filtrer Mes skins par nom. */
const FILTER_FROM = 9;
/** Durée d'affichage d'une confirmation (« Skin porté », « Ajouté »…). */
const DONE_MS = 8000;

const MODELS: { value: SkinModel; label: string; hint: string }[] = [
  { value: "classic", label: "Classiques", hint: "Bras de 4 pixels" },
  { value: "slim", label: "Fins", hint: "Bras de 3 pixels" },
];
const BACK = [
  { value: false, label: "Cape" },
  { value: true, label: "Élytres" },
];

/** Choix exclusif compact de l'aperçu : dos du personnage, bras. */
function Choice<T extends string | boolean>({
  label,
  value,
  options,
  disabled,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: { value: T; label: string; hint?: string }[];
  disabled?: boolean;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("flex gap-0.5 rounded-lg border border-border bg-sunken/90 p-0.5", className)}>
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          role="radio"
          aria-checked={value === option.value}
          title={option.hint}
          disabled={disabled}
          onClick={() => value !== option.value && onChange(option.value)}
          className={cn(
            "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors disabled:opacity-60",
            value === option.value ? "bg-selection text-foreground" : "text-muted-foreground enabled:hover:text-foreground",
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

type TileProps = {
  skin: SavedSkin;
  worn: boolean;
  tried: boolean;
  onTry: () => void;
  onRename: (name: string) => void;
  onExport: () => void;
  onRemove: () => void;
};

/**
 * Skin de la bibliothèque. Un clic l'essaie dans l'aperçu, rien n'est envoyé au compte ; le menu
 * des actions reste accessible en bas de la carte, sans recouvrir le personnage.
 */
function SkinTile({ skin, worn, tried, onTry, onRename, onExport, onRemove }: TileProps) {
  const [editing, setEditing] = useState(false);
  // Échap abandonne la saisie : le blur qui suit ne doit pas enregistrer.
  const keep = useRef(true);
  return (
    <li className="group relative flex min-w-0 flex-col">
      <button
        type="button"
        title={skin.name}
        aria-pressed={tried}
        aria-label={`Essayer ${skin.name}${worn ? ", porté actuellement" : ""}`}
        onClick={onTry}
        className={cn("panel absolute inset-0 transition-colors hover:border-primary/70 hover:bg-card-hover", worn && "border-primary/55 bg-primary/5", tried && selectedFrame)}
      />
      {worn && (
        <span className="pointer-events-none absolute top-2 left-2 z-10 flex items-center gap-1 rounded-md bg-primary px-1.5 py-0.5 text-[11px] font-bold text-primary-foreground">
          <Check className="size-3" strokeWidth={3} aria-hidden />
          Porté
        </span>
      )}
      <div className="pointer-events-none relative flex h-[clamp(124px,20vh,188px)] items-center justify-center overflow-hidden rounded-t-lg pt-5">
        <img src={skin.texture} alt="" className="absolute inset-0 size-full scale-150 object-cover opacity-25 blur-2xl saturate-150" />
        <SkinPose texture={skin.texture} model={skin.model} className="relative h-full w-auto drop-shadow-[0_6px_6px_rgb(0_0_0/0.45)]" />
      </div>
      <div className="pointer-events-none relative flex h-12 items-center gap-1 border-t border-border pr-1.5 pl-2.5">
        {editing ? (
          <input
            autoFocus
            defaultValue={skin.name}
            maxLength={32}
            aria-label={`Nouveau nom pour ${skin.name}`}
            onFocus={(event) => event.currentTarget.select()}
            onKeyDown={(event) => {
              if (event.key === "Escape") keep.current = false;
              if (event.key === "Enter" || event.key === "Escape") event.currentTarget.blur();
            }}
            onBlur={(event) => {
              const name = event.currentTarget.value.trim();
              if (keep.current && name && name !== skin.name) onRename(name);
              keep.current = true;
              setEditing(false);
            }}
            className="pointer-events-auto h-7 min-w-0 flex-1 rounded-md border border-muted-foreground bg-sunken px-1.5 text-xs font-semibold outline-none"
          />
        ) : (
          <>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate text-[13px] font-bold">{skin.name}</span>
              <span className="truncate text-[11px] text-muted-foreground">{skin.model === "slim" ? "Bras fins" : "Bras classiques"}</span>
            </span>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" aria-label={`Actions pour ${skin.name}`} className="pointer-events-auto grid size-7 shrink-0 place-items-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground">
                  <Ellipsis className="size-4" aria-hidden />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setEditing(true)}><Pencil aria-hidden />Renommer</DropdownMenuItem>
                <DropdownMenuItem onSelect={onExport}><Download aria-hidden />Exporter en PNG</DropdownMenuItem>
                <DropdownMenuItem destructive onSelect={onRemove}><Trash2 aria-hidden />Retirer de mes skins</DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </div>
    </li>
  );
}

function AddSkinButton({ onFile }: { onFile: (file: File) => void }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      <button type="button" onClick={() => input.current?.click()} className={primaryButton}>
        <Plus className="size-4" aria-hidden />
        Ajouter un skin
      </button>
      <input
        ref={input}
        type="file"
        accept="image/png"
        multiple
        className="hidden"
        onChange={(event) => {
          for (const file of event.target.files ?? []) onFile(file);
          event.target.value = "";
        }}
      />
    </>
  );
}

const grid = "grid grid-cols-[repeat(auto-fill,minmax(125px,1fr))] gap-3";

/** Cape du compte, ou « Aucune » (`cape` absent) ; le choix passe par une confirmation. */
/** `active` : la cape de l'aperçu (encadrée) ; `worn` : celle du compte (coche). */
function CapeTile({ cape, active, worn, disabled, onSelect }: { cape?: Cape; active: boolean; worn: boolean; disabled: boolean; onSelect: () => void }) {
  const text = cape && ownedCapeText(cape.name);
  return (
    <li>
      <button
        type="button"
        aria-pressed={active}
        disabled={disabled}
        title={text ? `${text.name} : ${text.how}` : "Ne porter aucune cape"}
        onClick={onSelect}
        className={cn(
          "panel relative flex h-32 w-full flex-col items-center justify-end gap-2 px-2 pb-2.5 transition-colors enabled:hover:bg-card-hover enabled:hover:border-primary/60 disabled:opacity-60",
          active && "border-primary ring-1 ring-primary",
        )}
      >
        {worn && (
          <span aria-label="Portée" className="absolute top-1.5 right-1.5 grid size-5 place-items-center rounded-full bg-primary text-primary-foreground">
            <Check className="size-3.5" strokeWidth={3} aria-hidden />
          </span>
        )}
        <span className="grid flex-1 place-items-center">
          {cape ? <CapeFront texture={cape.texture} scale={4} className="drop-shadow-[0_6px_6px_rgb(0_0_0/0.45)]" /> : <X className="size-6 text-muted-foreground" aria-hidden />}
        </span>
        <span className="line-clamp-2 min-h-[2lh] w-full text-center text-xs leading-tight font-semibold">{text?.name ?? "Aucune"}</span>
      </button>
    </li>
  );
}

function StatusBanner({ status, onDismiss }: { status: SkinStatus; onDismiss: () => void }) {
  const Icon = status.kind === "busy" ? Spinner : status.kind === "error" ? CircleAlert : CircleCheck;
  return (
    <div
      role={status.kind === "error" ? "alert" : "status"}
      className={cn(
        "mt-4 flex items-center gap-2.5 rounded-lg border px-3 py-2 text-sm animate-in fade-in slide-in-from-top-1 duration-200",
        status.kind === "error" && "border-error/25 bg-error/[0.07] text-error",
        status.kind === "done" && "border-primary/25 bg-primary/[0.09] text-foreground",
        status.kind === "busy" && "border-border bg-card text-muted-foreground",
      )}
    >
      <Icon className={cn("size-4 shrink-0", status.kind === "done" && "text-primary")} aria-hidden />
      <span className="min-w-0 flex-1">{status.message}</span>
      {status.undo && (
        <button type="button" onClick={status.undo} className="flex items-center gap-1 font-semibold underline-offset-2 hover:underline">
          <Undo2 className="size-3.5" aria-hidden />
          Annuler
        </button>
      )}
      {status.kind !== "busy" && (
        <button type="button" aria-label="Fermer le message" onClick={onDismiss} className="grid size-6 shrink-0 place-items-center rounded-md transition-colors hover:bg-white/[0.06]">
          <X className="size-3.5" aria-hidden />
        </button>
      )}
    </div>
  );
}

/** Aperçu de l'essai : le skin essayé garde ta cape (ou celle du joueur), la cape essayée va sur ton skin. */
function trialLook(look: SkinLook, trial: Trial): SkinLook {
  if (trial.kind === "cape") return { ...look, cape: { id: trial.cape.id, name: trial.cape.title, texture: trial.cape.texture } };
  return { texture: trial.texture, model: trial.model, cape: trial.cape ? { id: "trial", name: trial.name, texture: trial.cape } : look.cape };
}

export function SkinsScreen(props: Props) {
  const visiblePage = usePageVisible();
  const { playerName, look, saved, activeId, onSelect, onAddFile, onRename, onRemove, onWornModel, onSkinModel, capes, onRemoteSkin, onWearCape, onExport, status, onDismissStatus, animateSkin } =
    props;
  const [view, setView] = useState<"mine" | "discover">("mine");
  /** La Découverte reste montée une fois ouverte : recherche et défilement sont gardés. */
  const [discoverOpened, setDiscoverOpened] = useState(false);
  const [discoverView, setDiscoverView] = useState<"skins" | "capes">("skins");
  const [trial, setTrial] = useState<Trial | null>(null);
  /** Cape de Mes capes choisie : l'aperçu la montre avec le skin affiché, « Porter » l'applique avec lui. */
  const [capeChoice, setCapeChoice] = useState<{ cape: Cape | null } | null>(null);
  /** Confirmation en cours : la cape, et le nom du skin essayé qui part avec elle. */
  const [capeRequest, setCapeRequest] = useState<{ cape: Cape | null; skin?: string } | null>(null);
  /** Bras demandés pour le skin porté, en attente de confirmation : l'aperçu les montre déjà. */
  const [modelRequest, setModelRequest] = useState<SkinModel | null>(null);
  const [filter, setFilter] = useState("");
  const [dropping, setDropping] = useState(false);
  const [elytra, setElytra] = useState(false);
  const [preview, setPreview] = useState<PreviewAction>();
  const [applying, setApplying] = useState(false);
  const tried = trial ? trialLook(look, trial) : look;
  const shown = modelRequest ? { ...look, model: modelRequest } : capeChoice ? { ...tried, cape: capeChoice.cape } : tried;
  const shownCape = shown.cape?.id ?? null;
  const triedSkin = trial?.kind === "skin" ? trial : null;
  const busy = applying || status?.kind === "busy";
  const show = (id: "mine" | "discover", inside?: "skins" | "capes") => {
    setView(id);
    if (id === "discover") setDiscoverOpened(true);
    if (inside) setDiscoverView(inside);
  };

  // Une confirmation s'efface d'elle-même ; le rappel change à chaque rendu de l'application.
  const dismiss = useRef(onDismissStatus);
  dismiss.current = onDismissStatus;
  useEffect(() => {
    if (status?.kind !== "done") return;
    const timer = window.setTimeout(() => dismiss.current(), DONE_MS);
    return () => window.clearTimeout(timer);
  }, [status]);

  const backKind = elytra ? "elytra" : "cape";
  const tryItem = (next: Trial) => {
    setTrial(next);
    if (next.kind === "cape") setCapeChoice(null);
    setPreview({ kind: next.kind === "skin" ? "skin" : backKind });
  };

  const reset = () => {
    setPreview({ kind: "front" });
    setTrial(null);
    setCapeChoice(null);
  };

  // Échap quitte l'essai, sauf dans un champ ou pendant la confirmation d'une cape.
  useEffect(() => {
    if (!visiblePage || (!trial && !capeChoice)) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || capeRequest || event.target instanceof HTMLInputElement) return;
      reset();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visiblePage, trial, capeChoice, capeRequest]);

  // L'essai reste affiché pendant l'envoi. Une réponse tardive laisse intact un nouvel essai.
  const apply = async (cape?: Cape | null) => {
    if (busy) return;
    setApplying(true);
    try {
      let result: WearResult;
      if (triedSkin) {
        const entry = saved.find((skin) => skin.id === triedSkin.savedId);
        result = entry ? onSelect({ ...entry, model: triedSkin.model }, cape) : onRemoteSkin(triedSkin, true, cape);
      } else {
        result = onWearCape(cape ?? null);
      }
      if ((await result) === false) return;
      setTrial((current) => (current === trial ? null : current));
      setCapeChoice((current) => (current === capeChoice ? null : current));
      const kind = cape === undefined ? "skin" : cape ? backKind : "back";
      setPreview((current) => (current === preview ? { kind } : current));
    } finally {
      setApplying(false);
    }
  };

  const wear = () => {
    if (capeChoice) return setCapeRequest({ cape: capeChoice.cape, skin: triedSkin?.name });
    if (triedSkin) void apply();
  };

  /** Une cape de Mes capes s'essaie avec le skin affiché ; recliquer celle qu'on porte annule le choix. */
  const pickCape = (cape: Cape | null) => {
    setPreview({ kind: cape ? backKind : "back" });
    if (trial?.kind === "cape") setTrial(null);
    setCapeChoice((cape?.id ?? null) === (look.cape?.id ?? null) ? null : { cape });
  };

  // Bras du skin essayé (gardés pour un skin de la bibliothèque), sinon du skin porté après confirmation.
  const changeModel = (model: SkinModel) => {
    setPreview({ kind: "skin" });
    if (!triedSkin) return setModelRequest(model);
    setTrial({ ...triedSkin, model });
    const entry = triedSkin.savedId ? saved.find((skin) => skin.id === triedSkin.savedId) : undefined;
    if (entry) onSkinModel(entry, model);
  };

  const needle = saved.length >= FILTER_FROM ? filter.trim().toLocaleLowerCase("fr") : "";
  const visible = needle ? saved.filter((skin) => skin.name.toLocaleLowerCase("fr").includes(needle)) : saved;

  return (
    <main className="flex min-h-0 flex-1">
      <CharacterColumn
        desktopDrag
        label="Aperçu du skin"
        skinLabel={triedSkin ? `Aperçu 3D du skin essayé, ${triedSkin.name}` : undefined}
        look={shown}
        animate={animateSkin}
        elytra={elytra}
        preview={preview}
        recenter={false}
        top={
          <div className="flex w-full items-center gap-1">
            <span className="mr-auto flex items-center gap-1.5 rounded-md bg-black/45 px-2.5 py-1.5 text-xs font-semibold" role="status">
              {trial || capeChoice ? "Essai en cours" : <><Check className="size-3.5 text-primary" aria-hidden />Skin porté</>}
            </span>
            {!triedSkin?.savedId && (
              <button
                type="button"
                onClick={() => onRemoteSkin(triedSkin ?? { texture: look.texture, model: look.model, name: playerName }, false)}
                disabled={!shown.texture}
                title="Ajouter à Mes skins"
                aria-label="Ajouter à Mes skins"
                className={iconButton}
              >
                <BookmarkPlus className="size-4" aria-hidden />
              </button>
            )}
            <button type="button" onClick={() => onExport(triedSkin ?? { texture: look.texture, name: playerName })} disabled={!shown.texture} title="Exporter en PNG" aria-label="Exporter en PNG" className={iconButton}>
              <Download className="size-4" aria-hidden />
            </button>
          </div>
        }
      >
        <div className="flex w-full max-w-72 flex-col gap-2">
          <p className="mb-1 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground compact-height:hidden">
            <MoveHorizontal className="size-3.5" aria-hidden />
            <span><span className="sr-only">Glisse de côté pour </span>Tourner</span>
            {animateSkin !== false && (
              <span className="ml-3 flex items-center gap-1 motion-reduce:hidden [.reduce-motion_&]:hidden">
                <MoveVertical className="size-3.5" aria-hidden />
                <span><span className="sr-only">Glisse vers le haut ou le bas pour </span>Attraper</span>
              </span>
            )}
          </p>
          {trial?.kind !== "cape" && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">Bras</span>
              <Choice label="Bras" value={triedSkin?.model ?? modelRequest ?? look.model} options={MODELS} disabled={!triedSkin && (busy || !look.texture)} onChange={changeModel} />
            </div>
          )}
          {shown.cape && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-semibold">Dos</span>
              <Choice
                label="Dos du personnage"
                value={elytra}
                options={BACK}
                onChange={(next) => {
                  setElytra(next);
                  setPreview({ kind: next ? "elytra" : "cape" });
                }}
              />
            </div>
          )}
          {triedSkin ? (
            <button type="button" onClick={wear} disabled={busy} className={primaryButton}>
              <Shirt className="size-4" aria-hidden />
              {capeChoice ? "Appliquer l’ensemble" : "Porter ce skin"}
            </button>
          ) : capeChoice ? (
            <button type="button" onClick={wear} disabled={busy} className={primaryButton}>
              <Shirt className="size-4" aria-hidden />
              {capeChoice.cape ? "Porter cette cape" : "Enlever ma cape"}
            </button>
          ) : trial?.kind === "cape" ? (
            trial.owned ? (
              trial.owned.id !== look.cape?.id ? (
                <button type="button" onClick={() => setCapeRequest({ cape: trial.owned })} disabled={busy} className={primaryButton}>
                  <Shirt className="size-4" aria-hidden />
                  Porter cette cape
                </button>
              ) : (
                <p className="text-center text-xs text-muted-foreground">Tu portes déjà cette cape.</p>
              )
            ) : (
              <p className="max-w-[240px] text-center text-xs text-muted-foreground">Tu ne possèdes pas cette cape : Minecraft ne permet de porter que les siennes.</p>
            )
          ) : null}
          {(trial || capeChoice) && (
            <button type="button" onClick={reset} className="flex min-h-7 items-center justify-center gap-2 text-xs font-semibold text-muted-foreground hover:text-foreground">
              <Undo2 className="size-4" aria-hidden />
              Revenir à mon skin
              <kbd className="rounded border border-border px-1 font-sans text-[10px] font-semibold text-muted-foreground">Échap</kbd>
            </button>
          )}
        </div>
      </CharacterColumn>

      <div className="min-w-0 flex-1 overflow-y-auto pb-10">
        <div className="px-(--page-x) pt-(--page-y) [&_header>div:first-child]:basis-auto">
          <PageHeader title="Skins" actions={<AddSkinButton onFile={onAddFile} />} />
        </div>
        {/* Onglets et messages restent visibles en descendant jusqu'aux capes. */}
        <div className="sticky top-0 z-10 border-b border-border/70 bg-background px-(--page-x) pt-4 pb-3">
          <Tabs
            label="Skins"
            value={view}
            onChange={show}
            items={[
              { id: "mine", label: "Ma collection", Icon: Library },
              { id: "discover", label: "Galerie", Icon: Images },
            ]}
          />
          {status && <StatusBanner status={status} onDismiss={onDismissStatus} />}
        </div>

        <div className="px-(--page-x)">
          {discoverOpened && (
            <div hidden={view !== "discover"} className="mt-5">
              <SkinGallery
                trial={trial}
                onTrial={tryItem}
                onSave={(skin) => onRemoteSkin(skin, false)}
                owned={capes}
                activeCapeId={look.cape?.id ?? null}
                view={discoverView}
                onView={setDiscoverView}
              />
            </div>
          )}

          <div hidden={view !== "mine"}>
            <section
              aria-labelledby="skins-saved"
              onDragOver={(event) => {
                if (!event.dataTransfer.types.includes("Files")) return;
                event.preventDefault();
                setDropping(true);
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDropping(false);
              }}
              onDrop={(event) => {
                event.preventDefault();
                setDropping(false);
                for (const file of event.dataTransfer.files) onAddFile(file);
              }}
              className={cn("mt-5 flex flex-col gap-3 rounded-xl transition-shadow duration-150", dropping && "ring-2 ring-accent ring-offset-8 ring-offset-background")}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <SectionTitle id="skins-saved" icon={Shirt}>
                  Mes skins <span className="font-sans text-sm font-semibold text-muted-foreground">{saved.length}</span>
                </SectionTitle>
                {saved.length >= FILTER_FROM && (
                  <SearchField className="w-56" label="Filtrer mes skins" value={filter} onChange={(event) => setFilter(event.target.value)} placeholder="Filtrer par nom…" />
                )}
              </div>
              <ul className={grid}>
                {visible.map((skin) => (
                  <SkinTile
                    key={skin.id}
                    skin={skin}
                    worn={skin.id === activeId}
                    tried={triedSkin?.savedId === skin.id}
                    onTry={() => tryItem({ kind: "skin", name: skin.name, texture: skin.texture, model: skin.model, cape: null, savedId: skin.id })}
                    onRename={(name) => {
                      if (triedSkin?.savedId === skin.id) setTrial({ ...triedSkin, name });
                      onRename(skin, name);
                    }}
                    onExport={() => onExport(skin)}
                    onRemove={() => {
                      if (triedSkin?.savedId === skin.id) setTrial(null);
                      onRemove(skin);
                    }}
                  />
                ))}
              </ul>
              {saved.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Ajoute un fichier .png, ou{" "}
                  <button type="button" onClick={() => show("discover")} className="font-semibold text-foreground underline underline-offset-2 hover:text-primary">
                    trouve un skin dans la Galerie
                  </button>
                  , Steve et Alex compris.
                </p>
              ) : needle && visible.length === 0 ? (
                <p className="text-sm text-muted-foreground wrap-anywhere">Aucun de tes skins ne s'appelle « {filter.trim()} ».</p>
              ) : (
                <p className="text-xs text-muted-foreground">Clique pour essayer un skin ou glisse un fichier PNG ici pour l’ajouter.</p>
              )}
            </section>

            <section aria-labelledby="skins-capes" className="mt-5 flex flex-col gap-3">
              <SectionTitle id="skins-capes" icon={Flag}>
                Mes capes
                {capes.length > 0 && <span className="font-sans text-sm font-semibold text-muted-foreground tabular-nums">{capes.length}</span>}
              </SectionTitle>
              {capes.length > 0 ? (
                <>
                  <ul className="grid grid-cols-[repeat(auto-fill,minmax(104px,1fr))] gap-3">
                    <CapeTile active={shownCape === null} worn={look.cape === null} disabled={busy} onSelect={() => pickCape(null)} />
                    {capes.map((cape) => (
                      <CapeTile key={cape.id} cape={cape} active={shownCape === cape.id} worn={look.cape?.id === cape.id} disabled={busy} onSelect={() => pickCape(cape)} />
                    ))}
                  </ul>
                  <p className="text-xs text-muted-foreground">Clique sur une cape pour l’essayer. Survole-la pour savoir comment l’obtenir.</p>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">Ce compte ne possède aucune cape.</p>
              )}
              <button
                type="button"
                onClick={() => show("discover", "capes")}
                className="flex items-center gap-1.5 self-start text-sm font-semibold text-foreground underline-offset-2 hover:text-primary hover:underline"
              >
                {capes.length > 0 ? "Voir toutes les capes de Minecraft" : "Voir comment en obtenir"}
                <ArrowRight className="size-4" aria-hidden />
              </button>
            </section>
          </div>
        </div>
      </div>

      <ModelDialog
        request={modelRequest}
        onCancel={() => setModelRequest(null)}
        onConfirm={(model) => {
          setModelRequest(null);
          onWornModel(model);
        }}
      />

      <CapeDialog
        request={capeRequest}
        onCancel={() => setCapeRequest(null)}
        onConfirm={(cape) => {
          setCapeRequest(null);
          void apply(cape);
        }}
      />
    </main>
  );
}
