import { listen } from "@tauri-apps/api/event";
import { ArchiveRestore, Check, Copy, ExternalLink, File, FileCode, Folder, FolderOpen, Globe, House, Keyboard, KeyRound, LogIn, Play, Plus, Save, Server, Square, Trash2, Upload, Users, X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { EditorShortcuts, helpKeys, saveKeys } from "@/components/EditorShortcuts";
import { EmptyState } from "@/components/EmptyState";
import { Page } from "@/components/Page";
import { SegmentBar } from "@/components/SegmentBar";
import { TextEditor } from "@/components/TextEditor";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { api, type ServerStatus } from "@/lib/api";
import { primaryButton, secondaryButton, slidingSegment } from "@/lib/buttons";
import { commandCompletions, EULA_URL, editorLanguage, localAddress, onlinePlayers, routeNote, MEMORY_CHOICES, PLAYIT_URL, PROPERTY_LABELS, SERVER_KINDS, serverVersions, sortProperties, type CreateKind, type EditorLanguage, type ServerBackup, type ServerEntry, type ServerFile, type ServerKind, type ServerProgress } from "@/lib/servers";
import { cn } from "@/lib/utils";
import { Line } from "@/screens/ConsoleScreen";
import { formatBytes } from "@/screens/SettingsScreen";
import type { AvailableVersion, InstanceEntry, LogEntry } from "@/types";

const CONSOLE_POLL_MS = 500;
const STATUS_POLL_MS = 3_000;
const field = "h-9 w-full rounded-md border border-border bg-sunken px-3 text-sm text-foreground outline-none select-text focus:border-accent disabled:opacity-60";
const dialog = "mc-frame gap-5 border-[var(--mc-outline)] bg-card p-6 ring-0 sm:max-w-[560px]";
const gb = (mb: number) => `${mb / 1024} Go`;
const kindLabel = (kind: ServerKind) => SERVER_KINDS.find((entry) => entry.id === kind)?.label ?? kind;
const dateTime = (seconds: number) => new Date(seconds * 1000).toLocaleString("fr-FR", { dateStyle: "medium", timeStyle: "short" });

/** Lance le jeu sur le serveur que `join` prépare (instance et adresse) ; rejette si c'est impossible. */
type OnJoin = (join: Promise<{ instance: string; address: string }>) => Promise<void>;
type Props = { onOpenLink: (url: string) => void; onNotice: (message: string) => void; onJoin: OnJoin };

/**
 * Serveurs Minecraft hébergés sur la machine du joueur : création (Vanilla, Fabric ou Paper),
 * démarrage et arrêt, console avec commandes, réglages et `server.properties`. Un serveur public
 * est joint par la box (port ouvert par UPnP), ou quand elle ne l'ouvre pas, en pair à pair avec
 * un code d'invitation (et par playit.gg s'il est associé). « Rejoindre un ami » prend ce code.
 */
export function ServersScreen({ onOpenLink, onNotice, onJoin }: Props) {
  const [servers, setServers] = useState<ServerEntry[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [joining, setJoining] = useState(false);
  const [linked, setLinked] = useState(false);
  const [lan, setLan] = useState<string | null>(null);

  const refresh = useCallback(
    () =>
      api
        .listServers()
        .then((list) => {
          setServers(list);
          setSelected((current) => (current && list.some((server) => server.id === current) ? current : (list[0]?.id ?? null)));
        })
        .catch((reason) => onNotice(String(reason))),
    [onNotice],
  );

  useEffect(() => {
    void refresh();
    api.playitLinked().then(setLinked).catch(() => {});
    api.lanAddress().then(setLan).catch(() => {});
    const unlisten = listen("server-exited", () => void refresh());
    return () => void unlisten.then((stop) => stop());
  }, [refresh]);

  const server = servers?.find((entry) => entry.id === selected) ?? null;
  return (
    <Page
      title="Serveurs"
      subtitle="Héberge un serveur Minecraft sur ce PC, et ouvre-le à tes amis."
      actions={
        <div className="flex gap-2">
          <button type="button" className={secondaryButton} onClick={() => setJoining(true)}>
            <Users className="size-4" aria-hidden />
            Rejoindre un ami
          </button>
          <button type="button" className={primaryButton} onClick={() => setCreating(true)}>
            <Plus className="size-4" aria-hidden />
            Créer un serveur
          </button>
        </div>
      }
      fixed
    >
      {servers === null ? (
        <Spinner className="mt-10 size-6 self-center" aria-label="Chargement des serveurs" />
      ) : servers.length === 0 ? (
        <EmptyState
          className="mt-8"
          title="Aucun serveur pour l'instant"
          hint="Le launcher installe le serveur et Java, puis le lance ici, avec sa console. Tes amis le rejoignent sur ton réseau, ou par Internet depuis leur launcher."
          action={
            <button type="button" className={primaryButton} onClick={() => setCreating(true)}>
              Créer un serveur
            </button>
          }
        />
      ) : (
        <div className="mt-6 flex min-h-0 flex-1 gap-5">
          <ul className="flex w-[clamp(190px,21vw,256px)] shrink-0 flex-col gap-1.5 overflow-y-auto rounded-xl border border-border bg-sunken p-2">
            {servers.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  aria-current={entry.id === selected ? "true" : undefined}
                  onClick={() => setSelected(entry.id)}
                  className={cn("flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left", entry.id === selected ? "bg-primary/12 ring-1 ring-primary/25 ring-inset" : "hover:bg-white/[0.04]")}
                >
                  <Server className="size-5 shrink-0 text-muted-foreground" aria-hidden />
                  <span className="min-w-0 flex-1">
                    <span title={entry.name} className="block truncate text-sm font-semibold">{entry.name}</span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {kindLabel(entry.kind)} {entry.minecraft}
                    </span>
                  </span>
                  {entry.running && <span className="size-2 shrink-0 rounded-full bg-primary" aria-label="Lancé" />}
                </button>
              </li>
            ))}
          </ul>
          {server && <ServerDetail key={server.id} server={server} lan={lan} onJoin={onJoin} linked={linked} onLinked={setLinked} onChanged={refresh} onOpenLink={onOpenLink} onNotice={onNotice} />}
        </div>
      )}
      <JoinCodeDialog open={joining} onOpenChange={setJoining} onJoin={onJoin} />
      <CreateServerDialog
        open={creating}
        onOpenChange={setCreating}
        onOpenLink={onOpenLink}
        onCreated={(id) => {
          setCreating(false);
          setSelected(id);
          void refresh();
        }}
      />
    </Page>
  );
}

/** Code d'invitation d'un ami : le launcher se connecte à son serveur, puis lance une instance qui le rejoint. */
function JoinCodeDialog({ open, onOpenChange, onJoin }: { open: boolean; onOpenChange: (open: boolean) => void; onJoin: OnJoin }) {
  const [code, setCode] = useState("");
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) setError(null);
  }, [open]);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setJoining(true);
    setError(null);
    onJoin(api.joinCode(code))
      .then(() => onOpenChange(false))
      .catch((reason) => setError(String(reason)))
      .finally(() => setJoining(false));
  };

  return (
    <Dialog open={open} onOpenChange={(value) => !joining && onOpenChange(value)}>
      <DialogContent className={dialog}>
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-normal">Rejoindre un ami</DialogTitle>
            <DialogDescription className="text-[13px] leading-relaxed">
              Ton ami trouve le code d'invitation dans son launcher, sous son serveur lancé. La partie passe directement de sa box à la tienne.
            </DialogDescription>
          </DialogHeader>
          <label className="grid gap-2">
            <span className="text-sm font-bold">Code d'invitation</span>
            <input
              value={code}
              onChange={(event) => setCode(event.target.value.toUpperCase())}
              maxLength={12}
              autoFocus
              disabled={joining}
              placeholder="7K3QZ9RT"
              spellCheck={false}
              autoComplete="off"
              className={cn(field, "font-pixel tracking-widest")}
            />
          </label>
          {error && <p role="alert" className="text-[13px] text-error">{error}</p>}
          <button type="submit" className={cn(primaryButton, "justify-self-start")} disabled={joining || code.trim().length < 8}>
            {joining ? <Spinner className="size-4" /> : <LogIn className="size-4" aria-hidden />}
            {joining ? "Connexion à son serveur…" : "Rejoindre"}
          </button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copier ${text}`}
      title="Copier"
      onClick={() => void navigator.clipboard.writeText(text).then(() => { setCopied(true); window.setTimeout(() => setCopied(false), 1500); })}
      className="text-muted-foreground hover:text-foreground"
    >
      {copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
    </button>
  );
}

type Section = "console" | "settings" | "properties" | "backups" | "files";
const SECTIONS: { id: Section; label: string }[] = [
  { id: "console", label: "Console" },
  { id: "settings", label: "Réglages" },
  { id: "properties", label: "Propriétés" },
  { id: "backups", label: "Sauvegardes" },
  { id: "files", label: "Fichiers" },
];

function ServerDetail({ server, lan, onJoin, linked, onLinked, onChanged, onOpenLink, onNotice }: { server: ServerEntry; lan: string | null; onJoin: OnJoin; linked: boolean; onLinked: (linked: boolean) => void; onChanged: () => Promise<void>; onOpenLink: (url: string) => void; onNotice: (message: string) => void }) {
  const [section, setSection] = useState<Section>("console");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const local = localAddress(server);

  useEffect(() => {
    setStatus(null);
    if (!server.running) return;
    let cancelled = false;
    const check = () => api.serverStatus(local).then((next) => !cancelled && setStatus(next)).catch(() => {});
    void check();
    const timer = window.setInterval(check, STATUS_POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [server.running, local]);

  const act = (action: Promise<unknown>) => {
    setBusy(true);
    action.catch((reason) => onNotice(String(reason))).finally(() => { setBusy(false); void onChanged(); });
  };

  const state = !server.running ? "Arrêté" : status?.online ? `En ligne · ${status.players ?? 0}/${status.max ?? "?"} joueurs` : "Démarrage…";
  const route = server.running ? server.route : null;
  const internet = route?.address ?? null;
  const code = route?.code ?? null;
  const note = routeNote(route);
  const lanAddress = lan && `${lan}:${server.port}`;
  return (
    <section aria-label={server.name} className="flex min-w-0 flex-1 flex-col gap-3 overflow-y-auto scroll-pb-3 pr-1 pb-1">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-2xl leading-tight wrap-anywhere">{server.name}</h2>
          <p className="text-sm text-muted-foreground">
            {kindLabel(server.kind)} {server.minecraft}
            {server.loader && server.kind === "paper" && ` · build ${server.loader}`}
            {server.loader && server.kind !== "paper" && ` · ${server.kind === "fabric" ? "loader " : ""}${server.loader}`}
            {server.modpack && " · modpack"} · <span className={cn(status?.online && "text-primary")}>{state}</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {server.running ? (
            <>
              <button type="button" className={primaryButton} disabled={busy || !status?.online} title={status?.online ? "Lance une instance de même version et rejoint le serveur" : "Attends que le serveur soit en ligne"} onClick={() => act(onJoin(api.prepareJoin(server.id)))}>
                <LogIn className="size-4" aria-hidden />
                Rejoindre
              </button>
              <button type="button" className={cn(primaryButton, "bg-destructive text-white")} disabled={busy} title="Enregistre les mondes puis arrête le serveur" onClick={() => act(api.stopServer(server.id))}>
                {busy ? <Spinner className="size-4" /> : <Square className="size-3.5 fill-current" aria-hidden />}
                Arrêter
              </button>
              <button type="button" className={cn(secondaryButton, "text-error")} title="Coupe le serveur sans enregistrer ses mondes" onClick={() => act(api.stopServer(server.id, true))}>
                Forcer l'arrêt
              </button>
            </>
          ) : (
            <button type="button" className={primaryButton} disabled={busy} onClick={() => act(api.startServer(server.id))}>
              {busy ? <Spinner className="size-4" /> : <Play className="size-4 fill-current" aria-hidden />}
              Démarrer
            </button>
          )}
          <button type="button" className={secondaryButton} aria-label="Ouvrir le dossier" title="Ouvrir le dossier" onClick={() => api.openServerFolder(server.id).catch((reason) => onNotice(String(reason)))}>
            <FolderOpen className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            className={cn(secondaryButton, confirmDelete && "text-error")}
            disabled={server.running || busy}
            aria-label={confirmDelete ? "Confirmer la suppression" : "Supprimer"}
            title="Supprimer (le dossier va à la corbeille)"
            onBlur={() => setConfirmDelete(false)}
            onClick={() => (confirmDelete ? act(api.deleteServer(server.id).then(() => onNotice("Serveur supprimé : son dossier est dans la corbeille."))) : setConfirmDelete(true))}
          >
            <Trash2 className="size-4" aria-hidden />
            {confirmDelete && "Confirmer"}
          </button>
        </div>
      </header>

      <dl className="panel grid gap-2 px-4 py-3 text-[13px]">
        <div className="flex items-center gap-2">
          <dt className="w-32 shrink-0 text-muted-foreground">Sur ce PC</dt>
          <dd className="min-w-0 truncate font-pixel">{local}</dd>
          <CopyButton text={local} />
        </div>
        {lanAddress && (
          <div className="flex items-center gap-2" title="Pour les joueurs connectés à la même box : le plus rapide, sans détour par Internet">
            <dt className="flex w-32 shrink-0 items-center gap-1.5 text-muted-foreground">
              <House className="size-3.5" aria-hidden />
              Même réseau
            </dt>
            <dd className="min-w-0 truncate font-pixel">{lanAddress}</dd>
            <CopyButton text={lanAddress} />
          </div>
        )}
        {code && (
          <div className="flex items-center gap-2" title="À donner à tes amis : ils le tapent dans « Rejoindre un ami », et le gardent pour les prochaines parties">
            <dt className="flex w-32 shrink-0 items-center gap-1.5 text-muted-foreground">
              <KeyRound className="size-3.5" aria-hidden />
              Invitation
            </dt>
            <dd className="min-w-0 truncate font-pixel tracking-widest">{code}</dd>
            <CopyButton text={code} />
          </div>
        )}
        {(internet || !code) && (
          <div className="flex items-center gap-2">
            <dt className="flex w-32 shrink-0 items-center gap-1.5 text-muted-foreground">
              <Globe className="size-3.5" aria-hidden />
              Sur Internet
            </dt>
            {internet ? (
              <>
                <dd className="min-w-0 truncate font-pixel">{internet}</dd>
                <CopyButton text={internet} />
              </>
            ) : (
              <dd className="text-muted-foreground">{!server.public ? "non publié (Réglages)" : server.running ? "indisponible" : "attribuée au démarrage"}</dd>
            )}
          </div>
        )}
        {note && <p className="border-t border-border pt-2 text-xs leading-relaxed text-muted-foreground">{note}</p>}
      </dl>

      <SegmentBar role="tablist" aria-label="Sections du serveur" value={section} className="shrink-0 self-start">
        {SECTIONS.map(({ id, label }) => (
          <button key={id} type="button" role="tab" aria-selected={section === id} onClick={() => setSection(id)} className={slidingSegment(section === id)}>
            {label}
          </button>
        ))}
      </SegmentBar>

      <div className="flex min-h-44 flex-1 flex-col">
        {section === "console" && <ServerConsole server={server} onNotice={onNotice} />}
        {section === "settings" && <ServerSettings server={server} linked={linked} onLinked={onLinked} onSaved={onChanged} onOpenLink={onOpenLink} onNotice={onNotice} />}
        {section === "properties" && <ServerProperties server={server} onSaved={onChanged} onNotice={onNotice} />}
        {section === "backups" && <ServerBackups server={server} onNotice={onNotice} />}
        {section === "files" && <ServerFiles server={server} onNotice={onNotice} />}
      </div>
    </section>
  );
}

const HISTORY_KEY = "clover.server-commands";
const HISTORY_SIZE = 100;

/** Commandes déjà envoyées à ce serveur, gardées d'un lancement à l'autre (la plus récente en dernier). */
function readHistory(id: string): string[] {
  try {
    const stored = JSON.parse(localStorage.getItem(`${HISTORY_KEY}.${id}`) ?? "[]");
    return Array.isArray(stored) ? stored.filter((line) => typeof line === "string") : [];
  } catch {
    return [];
  }
}

function ServerConsole({ server, onNotice }: { server: ServerEntry; onNotice: (message: string) => void }) {
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [command, setCommand] = useState("");
  const [history, setHistory] = useState(() => readHistory(server.id));
  // Position dans l'historique (↑/↓) et ligne en cours de frappe, retrouvée en redescendant.
  const browsing = useRef<{ index: number; draft: string } | null>(null);
  // Tab : complétions de la ligne tapée, et celle affichée.
  const [completion, setCompletion] = useState<{ choices: string[]; index: number } | null>(null);
  const players = useMemo(() => onlinePlayers(entries.map((entry) => entry.message)), [entries]);
  // Au plus 8 complétions affichées, autour de celle choisie par Tab.
  const first = completion ? Math.max(0, Math.min(completion.index - 3, completion.choices.length - 8)) : 0;
  const suggestions = (completion?.choices ?? (command.trim() ? commandCompletions(command, players) : [])).slice(first, first + 8);
  const session = useRef(0);
  const list = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    let last = 0;
    let first = true;
    const pull = () =>
      api.serverConsole(server.id, last).then((snapshot) => {
        if (cancelled) return;
        // Première lecture (tout depuis le début) ou nouveau lancement : la liste est remplacée.
        const replace = first || snapshot.session !== session.current;
        first = false;
        session.current = snapshot.session;
        if (snapshot.entries.length) last = snapshot.entries[snapshot.entries.length - 1].id;
        if (replace || snapshot.entries.length) setEntries((current) => (replace ? snapshot.entries : [...current, ...snapshot.entries].slice(-5000)));
      }).catch(() => {});
    void pull();
    const timer = server.running ? window.setInterval(pull, CONSOLE_POLL_MS) : undefined;
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [server.id, server.running]);

  useEffect(() => {
    const node = list.current;
    if (node) node.scrollTop = node.scrollHeight;
  }, [entries]);

  const type = (value: string) => {
    setCommand(value);
    setCompletion(null);
    browsing.current = null;
  };

  const send = (event: React.FormEvent) => {
    event.preventDefault();
    const line = command.trim();
    if (!line) return;
    api
      .serverCommand(server.id, line)
      .then(() => {
        type("");
        const next = [...history.filter((previous) => previous !== line), line].slice(-HISTORY_SIZE);
        setHistory(next);
        try {
          localStorage.setItem(`${HISTORY_KEY}.${server.id}`, JSON.stringify(next));
        } catch {
          // Sans stockage, l'historique vaut pour cette session seulement.
        }
      })
      .catch((reason) => onNotice(String(reason)));
  };

  const keys = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Tab") {
      const choices = completion?.choices ?? commandCompletions(command, players);
      if (!choices.length) return;
      event.preventDefault();
      const step = event.shiftKey ? -1 : 1;
      const index = completion ? (completion.index + step + choices.length) % choices.length : event.shiftKey ? choices.length - 1 : 0;
      setCompletion({ choices, index });
      setCommand(choices[index]);
    } else if (event.key === "ArrowUp" || event.key === "ArrowDown") {
      if (!history.length) return;
      event.preventDefault();
      const current = browsing.current ?? { index: history.length, draft: command };
      const index = Math.min(history.length, Math.max(0, current.index + (event.key === "ArrowUp" ? -1 : 1)));
      browsing.current = { index, draft: current.draft };
      setCompletion(null);
      setCommand(index === history.length ? current.draft : history[index]);
    } else if (event.key === "Escape" && completion) {
      setCompletion(null);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div ref={list} role="log" aria-label="Console du serveur" className="mc-slot min-h-0 flex-1 overflow-y-auto px-3 py-2 font-mono text-[12px] leading-[18px] select-text">
        {entries.length === 0 ? <p className="text-muted-foreground">{server.running ? "Démarrage du serveur…" : "Démarre le serveur pour voir sa console."}</p> : entries.map((entry) => <Line key={entry.id} entry={entry} />)}
      </div>
      <form onSubmit={send} className="relative flex gap-2">
        {server.running && suggestions.length > 0 && (
          <ul aria-label="Complétions (Tab)" className="absolute bottom-full left-0 z-10 mb-1 grid min-w-56 gap-0.5 rounded-lg border border-border bg-card p-1 font-mono text-[12px] shadow-lg">
            {suggestions.map((choice, index) => (
              <li key={choice}>
                <button
                  type="button"
                  tabIndex={-1}
                  className={cn("w-full rounded px-2 py-1 text-left hover:bg-white/[0.06]", completion?.index === first + index && "bg-primary/15 text-foreground")}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => type(`${choice} `)}
                >
                  {choice}
                </button>
              </li>
            ))}
          </ul>
        )}
        <input
          value={command}
          onChange={(event) => type(event.target.value)}
          onKeyDown={keys}
          disabled={!server.running}
          placeholder={server.running ? "Commande, par exemple : op TonPseudo (Tab complète, ↑ reprend la précédente)" : "Serveur arrêté"}
          aria-label="Commande du serveur"
          aria-autocomplete="list"
          spellCheck={false}
          autoComplete="off"
          className={cn(field, "font-mono")}
        />
        <button type="submit" className={secondaryButton} disabled={!server.running || !command.trim()}>
          Envoyer
        </button>
      </form>
    </div>
  );
}

function ServerSettings({ server, linked, onLinked, onSaved, onOpenLink, onNotice }: { server: ServerEntry; linked: boolean; onLinked: (linked: boolean) => void; onSaved: () => Promise<void>; onOpenLink: (url: string) => void; onNotice: (message: string) => void }) {
  const [name, setName] = useState(server.name);
  const [memory, setMemory] = useState(server.memoryMb);
  const [isPublic, setPublic] = useState(server.public);
  const [linking, setLinking] = useState(false);
  const [saving, setSaving] = useState(false);
  const locked = server.running;
  const changed = name.trim() !== server.name || memory !== server.memoryMb || isPublic !== server.public;

  const link = () => {
    setLinking(true);
    api
      .linkPlayit()
      .then(() => onLinked(true))
      .catch((reason) => onNotice(String(reason)))
      .finally(() => setLinking(false));
  };

  const save = (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    api
      .updateServer(server.id, name, memory, isPublic)
      .then(onSaved)
      .catch((reason) => onNotice(String(reason)))
      .finally(() => setSaving(false));
  };

  return (
    <form onSubmit={save} className="grid max-w-xl content-start gap-5 overflow-y-auto">
      {locked && <p className="text-[13px] text-muted-foreground">Arrête le serveur pour modifier ses réglages.</p>}
      <label className="grid gap-2">
        <span className="text-sm font-bold">Nom</span>
        <input value={name} onChange={(event) => setName(event.target.value)} maxLength={64} disabled={locked} className={field} />
      </label>
      <div className="grid gap-2">
        <span className="text-sm font-bold">Mémoire</span>
        <Select value={String(memory)} onValueChange={(value) => setMemory(Number(value))} disabled={locked}>
          <SelectTrigger aria-label="Mémoire du serveur" className="h-9 w-40">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {MEMORY_CHOICES.map((choice) => (
              <SelectItem key={choice} value={String(choice)}>
                {gb(choice)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="grid gap-3 rounded-lg border border-border px-4 py-3.5">
        <div className="flex items-center justify-between gap-4">
          <label htmlFor="server-public" className="grid gap-1">
            <span className="text-sm font-bold">Ouvert sur Internet</span>
            <span className="text-[13px] leading-relaxed text-muted-foreground">
              Le launcher ouvre le port du serveur sur ta box (UPnP) le temps qu'il tourne : tes amis te rejoignent directement, et ton adresse IP leur est visible.
            </span>
          </label>
          <Switch id="server-public" className="relative" checked={isPublic} disabled={locked} onCheckedChange={setPublic} />
        </div>
        <p className="text-[13px] leading-relaxed text-muted-foreground">
          Si ta box n'ouvre pas le port, le launcher affiche un code d'invitation sous le serveur lancé : tes amis le tapent dans « Rejoindre un ami », sans compte à créer. Facultatif : playit.gg donne en plus une adresse aux joueurs qui n'ont pas le launcher.
        </p>
        {linked ? (
          <button type="button" className="justify-self-start text-[13px] text-muted-foreground underline hover:text-foreground" disabled={locked} onClick={() => api.unlinkPlayit().then(() => { onLinked(false); onNotice("Compte playit.gg dissocié et tunnels du launcher supprimés. playit.gg garde l'agent « Clover Launcher » : retire-le de ton compte sur playit.gg, page Agents."); }).catch((reason) => onNotice(String(reason)))}>
            Dissocier le compte playit.gg
          </button>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" className={secondaryButton} disabled={linking} onClick={link}>
              {linking && <Spinner className="size-4" />}
              Associer playit.gg
            </button>
            <span className="text-[13px] text-muted-foreground">
              {linking ? "Valide l'association dans ton navigateur…" : <>Compte gratuit sur <button type="button" className="underline" onClick={() => onOpenLink(PLAYIT_URL)}>playit.gg</button>.</>}
            </span>
          </div>
        )}
      </div>
      <button type="submit" className={cn(primaryButton, "justify-self-start")} disabled={locked || !changed || saving}>
        Enregistrer
      </button>
    </form>
  );
}

function ServerProperties({ server, onSaved, onNotice }: { server: ServerEntry; onSaved: () => Promise<void>; onNotice: (message: string) => void }) {
  const [values, setValues] = useState<[string, string][] | null>(null);
  const [edited, setEdited] = useState<Record<string, string>>({});
  const locked = server.running;

  useEffect(() => {
    api.serverProperties(server.id).then((entries) => setValues(sortProperties(entries))).catch((reason) => onNotice(String(reason)));
  }, [server.id, server.running, onNotice]);

  if (!values) return <Spinner className="size-5" aria-label="Chargement des propriétés" />;
  if (values.length === 0) return <p className="text-[13px] text-muted-foreground">Le serveur écrit toutes ses propriétés à son premier démarrage.</p>;

  const save = () =>
    api
      .saveServerProperties(server.id, Object.entries(edited))
      .then(() => {
        setValues((current) => current?.map(([key, value]) => [key, edited[key] ?? value]) ?? null);
        setEdited({});
        // Le port affiché vient de ces propriétés.
        return onSaved();
      })
      .catch((reason) => onNotice(String(reason)));

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {locked && <p className="text-[13px] text-muted-foreground">Arrête le serveur pour modifier ses propriétés.</p>}
      <div className="grid min-h-0 flex-1 content-start gap-2 overflow-y-auto pr-2">
        {values.map(([key, value]) => (
          <label key={key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] items-center gap-3">
            <span className="min-w-0">
              <span className="block truncate text-sm">{PROPERTY_LABELS[key] ?? key}</span>
              {PROPERTY_LABELS[key] && <span className="block truncate font-mono text-[11px] text-muted-foreground">{key}</span>}
            </span>
            <input value={edited[key] ?? value} disabled={locked} spellCheck={false} onChange={(event) => setEdited((current) => ({ ...current, [key]: event.target.value }))} className={cn(field, "font-mono")} />
          </label>
        ))}
      </div>
      <button type="button" className={cn(primaryButton, "self-start")} disabled={locked || Object.keys(edited).length === 0} onClick={() => void save()}>
        Enregistrer les propriétés
      </button>
    </div>
  );
}

function ServerBackups({ server, onNotice }: { server: ServerEntry; onNotice: (message: string) => void }) {
  const [backups, setBackups] = useState<ServerBackup[] | null>(null);
  const [working, setWorking] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);

  const load = useCallback(() => api.serverBackups(server.id).then(setBackups).catch((reason) => onNotice(String(reason))), [server.id, onNotice]);
  useEffect(() => void load(), [load]);

  const run = (key: string, action: Promise<unknown>, done?: string) => {
    setWorking(key);
    setConfirm(null);
    action
      .then(() => done && onNotice(done))
      .catch((reason) => onNotice(String(reason)))
      .finally(() => {
        setWorking(null);
        void load();
      });
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={primaryButton} disabled={working !== null} onClick={() => run("new", api.backupServer(server.id), "Mondes sauvegardés.")}>
          {working === "new" && <Spinner className="size-4" />}
          Sauvegarder maintenant
        </button>
        <span className="text-[13px] text-muted-foreground">
          {server.running ? "Le serveur écrit ses mondes avant l'archive : les joueurs restent connectés." : "Copie des mondes dans le dossier backups du serveur."}
        </span>
      </div>
      {backups === null ? (
        <Spinner className="size-5" aria-label="Chargement des sauvegardes" />
      ) : backups.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Aucune sauvegarde pour l'instant.</p>
      ) : (
        <ul className="grid min-h-0 content-start gap-1.5 overflow-y-auto pr-2">
          {backups.map((backup) => (
            <li key={backup.name} className="flex items-center gap-3 rounded-lg border border-border px-3 py-2">
              <span className="min-w-0 flex-1">
                <span className="block text-sm">{dateTime(backup.created)}</span>
                <span className="block text-xs text-muted-foreground">{formatBytes(backup.size)}</span>
              </span>
              <button
                type="button"
                className={cn(secondaryButton, confirm === `restore:${backup.name}` && "text-error")}
                disabled={server.running || working !== null}
                title={server.running ? "Arrête le serveur pour restaurer" : "Remplace les mondes actuels (mis à la corbeille)"}
                onBlur={() => setConfirm(null)}
                onClick={() => (confirm === `restore:${backup.name}` ? run(backup.name, api.restoreBackup(server.id, backup.name), "Sauvegarde restaurée : les anciens mondes sont dans la corbeille.") : setConfirm(`restore:${backup.name}`))}
              >
                {working === backup.name ? <Spinner className="size-4" /> : <ArchiveRestore className="size-4" aria-hidden />}
                {confirm === `restore:${backup.name}` ? "Confirmer" : "Restaurer"}
              </button>
              <button
                type="button"
                className={cn(secondaryButton, confirm === `delete:${backup.name}` && "text-error")}
                disabled={working !== null}
                aria-label={confirm === `delete:${backup.name}` ? "Confirmer la suppression" : "Supprimer la sauvegarde"}
                onBlur={() => setConfirm(null)}
                onClick={() => (confirm === `delete:${backup.name}` ? run(`delete:${backup.name}`, api.deleteBackup(server.id, backup.name)) : setConfirm(`delete:${backup.name}`))}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ServerFiles({ server, onNotice }: { server: ServerEntry; onNotice: (message: string) => void }) {
  const [path, setPath] = useState("");
  const [files, setFiles] = useState<ServerFile[] | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ path: string; language: EditorLanguage } | null>(null);
  const join = (name: string) => (path ? `${path}/${name}` : name);

  const load = useCallback(() => api.serverFiles(server.id, path).then(setFiles).catch((reason) => { onNotice(String(reason)); setPath(""); }), [server.id, path, onNotice]);
  useEffect(() => void load(), [load]);

  const parts = path ? path.split("/") : [];
  const fail = (reason: unknown) => onNotice(String(reason));
  const open = (file: ServerFile) => {
    const language = editorLanguage(file.name);
    if (language) setEditing({ path: join(file.name), language });
    else api.openServerFile(server.id, join(file.name)).catch(fail);
  };
  if (editing) return <ServerFileEditor key={editing.path} server={server} {...editing} onClose={() => { setEditing(null); void load(); }} onNotice={onNotice} />;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Dossier courant" className="flex min-w-0 flex-wrap items-center gap-1 text-sm">
          <button type="button" className="hover:underline" onClick={() => setPath("")}>
            {server.name}
          </button>
          {parts.map((part, index) => (
            <span key={index} className="flex items-center gap-1">
              <span className="text-muted-foreground">/</span>
              <button type="button" className="hover:underline" onClick={() => setPath(parts.slice(0, index + 1).join("/"))}>
                {part}
              </button>
            </span>
          ))}
        </nav>
        <button type="button" className={secondaryButton} onClick={() => api.addServerFiles(server.id, path).then((count) => count > 0 && void load()).catch(fail)}>
          <Upload className="size-4" aria-hidden />
          Ajouter des fichiers
        </button>
      </div>
      {files === null ? (
        <Spinner className="size-5" aria-label="Chargement des fichiers" />
      ) : files.length === 0 ? (
        <p className="text-[13px] text-muted-foreground">Dossier vide.</p>
      ) : (
        <ul className="grid min-h-0 content-start gap-0.5 overflow-y-auto pr-2">
          {files.map((file) => (
            <li key={file.name} className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-white/[0.04]">
              <button
                type="button"
                className="flex min-w-0 flex-1 items-center gap-2 text-left text-sm"
                title={file.directory ? "Ouvrir le dossier" : editorLanguage(file.name) ? "Modifier dans le launcher" : "Ouvrir avec l'application du système"}
                onClick={() => (file.directory ? setPath(join(file.name)) : open(file))}
              >
                {file.directory ? <Folder className="size-4 shrink-0 text-primary" aria-hidden /> : editorLanguage(file.name) ? <FileCode className="size-4 shrink-0 text-muted-foreground" aria-hidden /> : <File className="size-4 shrink-0 text-muted-foreground" aria-hidden />}
                <span className="truncate">{file.name}</span>
              </button>
              <span className="w-20 shrink-0 text-right text-xs text-muted-foreground">{file.directory ? "" : formatBytes(file.size)}</span>
              <span className="hidden w-36 shrink-0 text-right text-xs text-muted-foreground md:block">{dateTime(file.modified)}</span>
              <button
                type="button"
                className={cn("shrink-0 text-muted-foreground hover:text-foreground disabled:opacity-40", confirm === file.name && "text-error")}
                disabled={server.running}
                aria-label={confirm === file.name ? `Confirmer : ${file.name} à la corbeille` : `Mettre ${file.name} à la corbeille`}
                title={server.running ? "Arrête le serveur pour supprimer" : confirm === file.name ? "Cliquer encore pour confirmer" : "Mettre à la corbeille"}
                onBlur={() => setConfirm(null)}
                onClick={() => (confirm === file.name ? api.trashServerFile(server.id, join(file.name)).then(load).catch(fail).finally(() => setConfirm(null)) : setConfirm(file.name))}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Fichier texte du serveur ouvert dans l'éditeur ; Fermer demande confirmation s'il reste des changements. */
function ServerFileEditor({ server, path, language, onClose, onNotice }: { server: ServerEntry; path: string; language: EditorLanguage; onClose: () => void; onNotice: (message: string) => void }) {
  const [initial, setInitial] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [shortcuts, setShortcuts] = useState(false);
  const text = useRef("");
  const saved = useRef("");

  useEffect(() => {
    api
      .readServerText(server.id, path)
      .then((contents) => { text.current = saved.current = contents; setInitial(contents); })
      .catch((reason) => { onNotice(String(reason)); onClose(); });
  }, [server.id, path]); // eslint-disable-line react-hooks/exhaustive-deps -- recharger seulement pour un autre fichier

  const save = () => {
    if (saving || text.current === saved.current) return;
    setSaving(true);
    const contents = text.current;
    api
      .writeServerText(server.id, path, contents)
      .then(() => { saved.current = contents; setDirty(text.current !== contents); })
      .catch((reason) => onNotice(String(reason)))
      .finally(() => setSaving(false));
  };
  const parts = path.split("/");
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="flex min-w-0 items-center gap-1 truncate text-sm">
          <span className="text-muted-foreground">{[server.name, ...parts.slice(0, -1)].join(" / ")} /</span>
          <span className="font-semibold">{parts[parts.length - 1]}</span>
          {dirty && <span className="ml-1 size-2 shrink-0 rounded-full bg-accent" title="Modifications non enregistrées" />}
        </p>
        <div className="flex gap-2">
          <button type="button" className={secondaryButton} aria-label="Raccourcis de l’éditeur" aria-haspopup="dialog" title={`Raccourcis de l’éditeur (${helpKeys})`} onClick={() => setShortcuts(true)}>
            <Keyboard className="size-4" aria-hidden />
          </button>
          <button type="button" className={primaryButton} disabled={!dirty || saving} title={saveKeys} onClick={save}>
            {saving ? <Spinner className="size-4" /> : <Save className="size-4" aria-hidden />}
            Enregistrer
          </button>
          <button type="button" className={secondaryButton} aria-label="Ouvrir avec l'application du système" title="Ouvrir avec l'application du système" onClick={() => api.openServerFile(server.id, path).catch((reason) => onNotice(String(reason)))}>
            <ExternalLink className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            className={cn(secondaryButton, confirmClose && "text-error")}
            onBlur={() => setConfirmClose(false)}
            onClick={() => (dirty && !confirmClose ? setConfirmClose(true) : onClose())}
          >
            <X className="size-4" aria-hidden />
            {confirmClose ? "Fermer sans enregistrer" : "Fermer"}
          </button>
        </div>
      </div>
      <EditorShortcuts language={language} open={shortcuts} onOpenChange={setShortcuts} />
      {initial === null ? (
        <Spinner className="size-5" aria-label="Chargement du fichier" />
      ) : (
        <TextEditor
          initial={initial}
          language={language}
          onChange={(contents) => { text.current = contents; setDirty(contents !== saved.current); }}
          onSave={save}
          onShortcuts={() => setShortcuts(true)}
        />
      )}
    </div>
  );
}

function CreateServerDialog({ open, onOpenChange, onOpenLink, onCreated }: { open: boolean; onOpenChange: (open: boolean) => void; onOpenLink: (url: string) => void; onCreated: (id: string) => void }) {
  const [name, setName] = useState("");
  const [kind, setKind] = useState<CreateKind>("paper");
  const [available, setAvailable] = useState<AvailableVersion[]>([]);
  const [packs, setPacks] = useState<InstanceEntry[]>([]);
  const [pack, setPack] = useState("");
  const [minecraft, setMinecraft] = useState("");
  const [memory, setMemory] = useState(4096);
  const [optimize, setOptimize] = useState(true);
  const [eula, setEula] = useState(false);
  const [saving, setSaving] = useState(false);
  const [progress, setProgress] = useState<ServerProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setEula(false);
    setError(null);
    api
      .instanceVersions()
      .then(setAvailable)
      .catch((reason) => setError(String(reason)));
    api
      .listInstances()
      .then((list) => setPacks(list.filter((entry) => entry.modpack && ["fabric", "forge", "neoforge"].includes(entry.kind))))
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (!saving) return;
    const unlisten = listen<ServerProgress>("server-create-progress", (event) => setProgress(event.payload));
    return () => {
      setProgress(null);
      void unlisten.then((stop) => stop());
    };
  }, [saving]);

  const modpack = kind === "modpack";
  const versions = modpack ? [] : serverVersions(available, kind);
  // Version retenue absente pour ce type (Vanilla avant la 1.17) : la plus récente à la place.
  useEffect(() => {
    if (versions.length && !versions.includes(minecraft)) setMinecraft(versions[0]);
  }, [versions, minecraft]);
  useEffect(() => {
    if (packs.length && !packs.some((entry) => entry.id === pack)) setPack(packs[0].id);
  }, [packs, pack]);
  const chosenPack = packs.find((entry) => entry.id === pack);

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    api
      .createServer({
        name,
        kind: modpack ? "fabric" : kind,
        minecraft: modpack ? (chosenPack?.minecraft ?? "") : minecraft,
        loader: null,
        memoryMb: memory,
        eula,
        optimize: kind === "fabric" && optimize,
        modpackInstance: modpack ? pack : null,
      })
      .then(onCreated)
      .catch((reason) => setError(String(reason)))
      .finally(() => setSaving(false));
  };

  const percent = progress && progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : null;
  return (
    <Dialog open={open} onOpenChange={(value) => !saving && onOpenChange(value)}>
      <DialogContent className={dialog}>
        <form onSubmit={submit} className="grid gap-5">
          <DialogHeader>
            <DialogTitle className="font-display text-2xl font-normal">Créer un serveur</DialogTitle>
            <DialogDescription className="text-[13px] leading-relaxed">Le launcher télécharge le serveur et le Java qu'il lui faut. Il tourne sur ce PC tant qu'il est lancé.</DialogDescription>
          </DialogHeader>
          <label className="grid gap-2">
            <span className="text-sm font-bold">Nom</span>
            <input value={name} onChange={(event) => setName(event.target.value)} maxLength={64} autoFocus disabled={saving} placeholder="Survie entre amis" className={field} />
          </label>
          <div className="grid gap-2">
            <span className="text-sm font-bold">Type</span>
            <SegmentBar role="radiogroup" aria-label="Type de serveur" value={kind} className="self-start">
              {SERVER_KINDS.map((entry) => (
                <button key={entry.id} type="button" role="radio" aria-checked={kind === entry.id} disabled={saving} onClick={() => setKind(entry.id)} className={slidingSegment(kind === entry.id)}>
                  {entry.label}
                </button>
              ))}
            </SegmentBar>
            <span className="text-[13px] text-muted-foreground">{SERVER_KINDS.find((entry) => entry.id === kind)?.hint}</span>
          </div>
          <div className="flex flex-wrap gap-4">
            {modpack ? (
              <div className="grid min-w-0 flex-1 gap-2">
                <span className="text-sm font-bold">Instance</span>
                {packs.length === 0 ? (
                  <span className="text-[13px] text-muted-foreground">Installe d'abord un modpack depuis Découvrir : le serveur reprend sa version.</span>
                ) : (
                  <Select value={pack} onValueChange={setPack} disabled={saving}>
                    <SelectTrigger aria-label="Instance du modpack" className="h-9 w-full">
                      <SelectValue placeholder="…" />
                    </SelectTrigger>
                    <SelectContent>
                      {packs.map((entry) => (
                        <SelectItem key={entry.id} value={entry.id}>
                          {entry.name} · {entry.minecraft}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              </div>
            ) : (
              <div className="grid gap-2">
                <span className="text-sm font-bold">Version</span>
                <Select value={minecraft} onValueChange={setMinecraft} disabled={saving || versions.length === 0}>
                  <SelectTrigger aria-label="Version de Minecraft" className="h-9 w-40">
                    <SelectValue placeholder="…" />
                  </SelectTrigger>
                  <SelectContent>
                    {versions.map((version) => (
                      <SelectItem key={version} value={version}>
                        {version}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="grid gap-2">
              <span className="text-sm font-bold">Mémoire</span>
              <Select value={String(memory)} onValueChange={(value) => setMemory(Number(value))} disabled={saving}>
                <SelectTrigger aria-label="Mémoire du serveur" className="h-9 w-32">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MEMORY_CHOICES.map((choice) => (
                    <SelectItem key={choice} value={String(choice)}>
                      {gb(choice)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          {kind === "fabric" && (
            <label className="flex items-start gap-2.5 text-[13px] leading-relaxed">
              <input type="checkbox" checked={optimize} onChange={(event) => setOptimize(event.target.checked)} disabled={saving} className="mt-1 accent-[var(--primary)]" />
              <span>Ajouter les mods d'optimisation Lithium, FerriteCore et Krypton : plus de joueurs pour moins de processeur et de mémoire, sans rien changer au jeu.</span>
            </label>
          )}
          <label className="flex items-start gap-2.5 text-[13px] leading-relaxed">
            <input type="checkbox" checked={eula} onChange={(event) => setEula(event.target.checked)} disabled={saving} className="mt-1 accent-[var(--primary)]" />
            <span>
              J'accepte le{" "}
              <button type="button" className="underline" onClick={() => onOpenLink(EULA_URL)}>
                contrat de licence de Minecraft
              </button>
              , obligatoire pour faire tourner un serveur.
            </span>
          </label>
          {error && <p role="alert" className="text-[13px] text-error">{error}</p>}
          <div className="flex items-center justify-end gap-3">
            {saving && (
              <span role="status" className="text-[13px] text-muted-foreground">
                {progress ? `${progress.step}${percent !== null ? ` · ${percent} %` : "…"}` : "Préparation…"}
              </span>
            )}
            <button type="submit" className={primaryButton} disabled={saving || !name.trim() || !eula || (modpack ? !chosenPack : !minecraft)}>
              {saving && <Spinner className="size-4" />}
              Créer
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
