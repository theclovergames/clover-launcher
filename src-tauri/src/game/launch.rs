//! Construction de la ligne de commande et démarrage du jeu.

use std::io::{LineWriter, Read};
use std::process::Stdio;
use std::time::Duration;

use tauri::{AppHandle, Emitter, Manager};

use super::console;
use super::client_mod::ClientMode;
use super::games::{Exited, Games};
use super::install::Installation;
use super::quick_play;
use super::version::expand;
use super::{auto_memory_mb, GameError, LaunchOptions, Paths, Result};
use crate::auth::Session;
use crate::presence::{Place, Presence, State};
use crate::store::RecentServer;

/// Le jeu remplace son journal Quick Play à chaque connexion : le relire assez souvent pour ne
/// manquer aucun serveur rejoint pendant la partie. Le statut Discord suit au même rythme.
const QUICK_PLAY_POLL: Duration = Duration::from_secs(2);
/// Attente de la fin de la sortie une fois le jeu fermé.
const OUTPUT_GRACE: Duration = Duration::from_secs(3);

/// Arguments Java « optimisés » : le ramasse-miettes G1 réglé comme le launcher officiel de
/// Minecraft, pour des pauses courtes (moins de saccades). Valables de Java 8 à Java 25.
pub const OPTIMIZED_JAVA_ARGS: &[&str] = &[
    "-XX:+UnlockExperimentalVMOptions",
    "-XX:+UseG1GC",
    "-XX:G1NewSizePercent=20",
    "-XX:G1ReservePercent=20",
    "-XX:MaxGCPauseMillis=50",
    "-XX:G1HeapRegionSize=32M",
];

/// Découpe une ligne d'arguments sur les espaces ; des guillemets doubles groupent (`-Dx="a b"` →
/// `-Dx=a b`). Pas d'échappement par `\` : un chemin Windows (`C:\java\agent.jar`) reste intact.
fn split_arguments(line: &str) -> Vec<String> {
    let mut arguments = Vec::new();
    let mut current = String::new();
    let (mut quoted, mut started) = (false, false);
    for character in line.chars() {
        match character {
            '"' => {
                quoted = !quoted;
                started = true;
            }
            character if character.is_whitespace() && !quoted => {
                if started {
                    arguments.push(std::mem::take(&mut current));
                    started = false;
                }
            }
            character => {
                current.push(character);
                started = true;
            }
        }
    }
    if started {
        arguments.push(current);
    }
    arguments
}

/// Arguments Java d'un lancement : les optimisés si demandés, puis ceux du launcher, puis ceux de
/// l'instance. Un ramasse-miettes choisi à la main (`-XX:+UseZGC`…) remplace les optimisés : Java
/// refuse d'en avoir deux.
pub fn java_arguments(optimized: bool, launcher: &str, instance: &str) -> Vec<String> {
    let chosen: Vec<String> = split_arguments(launcher).into_iter().chain(split_arguments(instance)).collect();
    let own_collector = chosen.iter().any(|argument| argument.starts_with("-XX:+Use") && argument.ends_with("GC"));
    let optimized = if optimized && !own_collector { OPTIMIZED_JAVA_ARGS } else { &[] };
    optimized.iter().copied().map(str::to_owned).chain(chosen).collect()
}

/// Options de la JVM qui lancent un autre programme, chargent du code (agent, bibliothèque native,
/// classes avant celles du jeu) ou lisent d'autres options dans un fichier (`@fichier`,
/// `-XX:VMOptionsFile`, `-XX:Flags`) : refusées dans les arguments saisis par le joueur (réglages
/// du launcher et des instances). Comparées en minuscules, au début de chaque argument.
const FORBIDDEN_JAVA_ARGS: &[&str] = &[
    "@",
    "-xx:onerror",
    "-xx:onoutofmemoryerror",
    "-xx:vmoptionsfile",
    "-xx:flags",
    "-javaagent",
    "-agentpath",
    "-agentlib",
    "-xrun",
    "-xbootclasspath",
    "--class-path",
    "--module-path",
    "--upgrade-module-path",
    "--patch-module",
    "-djava.system.class.loader",
    "-djava.library.path",
    "-dorg.lwjgl.librarypath",
];
/// Options courtes qui remplacent le classpath ou le programme lancé : refusées telles quelles.
const FORBIDDEN_EXACT_JAVA_ARGS: &[&str] = &["-cp", "-classpath", "-p", "-jar"];

/// Vérifie des arguments Java saisis par le joueur, à l'enregistrement et au lancement.
pub fn validate_java_args(arguments: &str) -> std::result::Result<(), String> {
    if arguments.len() > 2000 {
        return Err("Arguments Java trop longs (2000 caractères au plus).".into());
    }
    let forbidden = |argument: &String| {
        let argument = argument.to_ascii_lowercase();
        FORBIDDEN_EXACT_JAVA_ARGS.contains(&argument.as_str()) || FORBIDDEN_JAVA_ARGS.iter().any(|forbidden| argument.starts_with(forbidden))
    };
    match split_arguments(arguments).iter().find(|argument| forbidden(argument)) {
        Some(argument) => Err(format!("Argument Java refusé : {argument}.")),
        None => Ok(()),
    }
}

/// Où Quick Play fait entrer le jeu dès son ouverture, au lieu du menu.
pub enum QuickPlay {
    /// Serveur, par son adresse.
    Server(String),
    /// Monde solo, par le nom de son dossier dans `saves/` (Minecraft 1.20 et suivantes).
    World(String),
}

pub(crate) fn build_arguments(paths: &Paths, installation: &Installation, session: &Session, quick_play: Option<&QuickPlay>, options: &LaunchOptions) -> Result<Vec<String>> {
    let Installation { vanilla, loader, classpath, logging_argument, .. } = installation;
    let version_id = loader.as_ref().map_or(vanilla.id.as_str(), |loader| &loader.id);
    let natives = paths.natives.join(version_id);

    let separator = if cfg!(windows) { ";" } else { ":" };
    let classpath = classpath.iter().map(|path| path.to_string_lossy()).collect::<Vec<_>>().join(separator);
    let index = vanilla.asset_index.as_ref().map(|index| index.id.clone()).unwrap_or_default();
    // Minecraft traite une chaîne vide comme « absent » pour clientId et xuid.
    let variables = [
        ("auth_player_name", session.profile.name.clone()),
        ("auth_uuid", session.profile.uuid.replace('-', "")),
        ("auth_access_token", session.minecraft_token.clone()),
        // Avant la 1.6 : jeton et UUID dans un seul argument.
        ("auth_session", format!("token:{}:{}", session.minecraft_token, session.profile.uuid.replace('-', ""))),
        ("auth_xuid", String::new()),
        ("user_type", "msa".into()),
        ("user_properties", "{}".into()),
        ("clientid", String::new()),
        ("version_name", version_id.to_owned()),
        ("version_type", vanilla.kind.clone().unwrap_or_else(|| "release".into())),
        ("game_directory", paths.game.to_string_lossy().into_owned()),
        ("assets_root", paths.assets.to_string_lossy().into_owned()),
        // Anciennes versions : leurs assets par leur nom (voir `install`), sinon dans `resources/`.
        ("game_assets", {
            let named = paths.assets.join("virtual").join(&index);
            if named.is_dir() { named } else { paths.game.join("resources") }.to_string_lossy().into_owned()
        }),
        ("assets_index_name", index),
        ("natives_directory", natives.to_string_lossy().into_owned()),
        ("classpath", classpath),
        ("library_directory", paths.libraries.to_string_lossy().into_owned()),
        ("classpath_separator", separator.to_owned()),
        ("launcher_name", "clover-launcher".into()),
        ("launcher_version", env!("CARGO_PKG_VERSION").into()),
        ("quickPlayMultiplayer", match quick_play { Some(QuickPlay::Server(address)) => address.clone(), _ => String::new() }),
        ("quickPlaySingleplayer", match quick_play { Some(QuickPlay::World(world)) => world.clone(), _ => String::new() }),
        ("quickPlayPath", paths.quick_play_log.to_string_lossy().into_owned()),
    ];
    let mut features = vec!["has_quick_plays_support"];
    match quick_play {
        Some(QuickPlay::Server(_)) => features.push("is_quick_play_multiplayer"),
        Some(QuickPlay::World(_)) => features.push("is_quick_play_singleplayer"),
        None => {}
    }

    let main_class = loader.as_ref().and_then(|loader| loader.main_class.clone())
        .or(vanilla.main_class.clone())
        .ok_or_else(|| GameError::InvalidVersion("classe principale absente".into()))?;
    let mut arguments = vec![format!("-Xmx{}M", options.memory_mb.unwrap_or_else(auto_memory_mb))];
    arguments.extend(options.java_args.iter().cloned());
    arguments.extend(logging_argument.iter().cloned());
    arguments.extend(expand(&vanilla.arguments.jvm, &features));
    if vanilla.arguments.jvm.is_empty() {
        arguments.extend(["-Djava.library.path=${natives_directory}".into(), "-cp".into(), "${classpath}".into()]);
        if cfg!(target_os = "macos") { arguments.push("-XstartOnFirstThread".into()); }
    }
    if let Some(loader) = &loader { arguments.extend(expand(&loader.arguments.jvm, &features)); }
    // Catalogue Clover chargé hors de `mods/`, que le joueur ne voit pas dans son dossier de jeu.
    if !options.clover_mods.is_empty() {
        let mods = options.clover_mods.iter().map(|path| path.to_string_lossy()).collect::<Vec<_>>().join(separator);
        arguments.push(format!("-Dfabric.addMods={mods}"));
    }
    arguments.push(main_class);
    arguments.extend(expand(&vanilla.arguments.game, &features));
    // Anciens profils : ceux du loader (Forge 1.12.2…) remplacent ceux de Mojang.
    let legacy = loader.as_ref().and_then(|loader| loader.minecraft_arguments.as_ref()).or(vanilla.minecraft_arguments.as_ref());
    if let Some(legacy) = legacy { arguments.extend(legacy.split_whitespace().map(str::to_owned)); }
    if let Some(loader) = &loader { arguments.extend(expand(&loader.arguments.game, &features)); }
    if options.fullscreen {
        arguments.push("--fullscreen".into());
    }
    if let Some((width, height)) = options.resolution {
        arguments.extend(["--width".into(), width.to_string(), "--height".into(), height.to_string()]);
    }
    if let Some(backend) = options.graphics_backend.filter(|_| has_graphics_backend(&client_jar(paths, &vanilla.id))) {
        arguments.extend(["--graphicsBackend".into(), backend.into()]);
    }
    // Sans la règle Quick Play solo (avant la 1.20), le jeu s'ouvrirait sur son menu sans le dire.
    if matches!(quick_play, Some(QuickPlay::World(_))) && !arguments.iter().any(|argument| argument == "--quickPlaySingleplayer") {
        return Err(GameError::NoWorldQuickPlay);
    }
    // Avant la 1.20, pas de Quick Play : `--server` et `--port`, lus depuis la 1.6.
    if let Some(QuickPlay::Server(address)) = quick_play.filter(|_| !arguments.iter().any(|argument| argument == "--quickPlayMultiplayer")) {
        match address.rsplit_once(':').filter(|(_, port)| port.parse::<u16>().is_ok()) {
            Some((host, port)) => arguments.extend(["--server".into(), host.to_owned(), "--port".into(), port.to_owned()]),
            None => arguments.extend(["--server".into(), address.clone()]),
        }
    }
    Ok(arguments.iter().map(|argument| substitute(argument, &variables)).collect())

}

/// Sous Java 8, certaines versions d'OpenAL Soft plantent à la fermeture de WASAPI.
/// La virgule conserve les pilotes de secours si DirectSound est indisponible.
fn openal_driver(game: &super::version::VersionJson, windows: bool, configured: bool) -> Option<(&'static str, &'static str)> {
    let legacy = game.java_version.as_ref().is_none_or(|java| java.component == super::install::LEGACY_JAVA);
    (windows && !configured && legacy && game.libraries.iter().any(|lib| lib.name.starts_with("org.lwjgl:lwjgl-openal:3.")))
        .then_some(("ALSOFT_DRIVERS", "dsound,"))
}

#[allow(clippy::too_many_arguments)]
pub async fn spawn(
    app: &AppHandle,
    instance: &str,
    paths: &Paths,
    installation: Installation,
    session: &Session,
    quick_play: Option<&QuickPlay>,
    options: &LaunchOptions,
    client: ClientMode,
    on_join: impl Fn(RecentServer) + Send + 'static,
) -> Result<()> {
    let mut arguments = build_arguments(paths, &installation, session, quick_play, options)?;
    if client == ClientMode::Compatibility {
        arguments.insert(0, super::client_mod::compatibility_argument(&paths.root)?);
    }
    let Installation { java, vanilla, loader, .. } = installation;
    let version_id = loader.as_ref().map_or(vanilla.id.as_str(), |loader| &loader.id);
    tokio::fs::create_dir_all(paths.natives.join(version_id)).await?;
    tokio::fs::create_dir_all(&paths.game).await?;
    tokio::fs::create_dir_all(&paths.logs).await?;
    // Écrit ligne par ligne : le fichier reste à jour pendant la partie.
    let output = LineWriter::new(std::fs::File::create(&paths.game_output)?);
    let started = std::time::SystemTime::now();
    let audio_configured = std::env::var_os("ALSOFT_DRIVERS").is_some() || std::env::var_os("ALSOFT_CONF").is_some();
    let bridge = if client == ClientMode::Native {
        app.state::<crate::servers::bridge::Bridge>().env(instance, &vanilla.id, session)
    } else {
        None
    };
    let mut child = tokio::process::Command::new(&java)
        .args(&arguments)
        .current_dir(&paths.game)
        .envs(openal_driver(&vanilla, cfg!(windows), audio_configured))
        .env_remove("CLOVER_LAUNCHER")
        .envs(bridge.map(|value| ("CLOVER_LAUNCHER", value)))
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| {
            crate::servers::bridge::game_closed(app, instance);
            GameError::Spawn(error)
        })?;
    let pid = child.id();
    if let Some(pid) = pid {
        super::window_title::start(pid, &vanilla.id);
    }
    let window_state = has_window_state(&client_jar(paths, &vanilla.id));
    let place = match quick_play {
        Some(QuickPlay::Server(address)) => Place::server(address),
        Some(QuickPlay::World(_)) => Place::World,
        None if window_state => Place::Menu,
        // Rien ne dira quand le jeu quitte son menu.
        None => Place::Unknown,
    };
    app.state::<Presence>().set_state(State::playing_now(place));
    // Lancé vers un serveur ou un monde, le jeu passe par son menu avant d'y entrer : la
    // destination tient jusqu'à la première partie.
    let mut titled = quick_play.is_none();
    let (Some(stdout), Some(stderr)) = (child.stdout.take(), child.stderr.take()) else {
        unreachable!("sorties du jeu redirigées juste au-dessus");
    };

    let app = app.clone();
    let log = paths.quick_play_log.clone();
    let root = paths.root.clone();
    let instance = instance.to_owned();
    let game = app.state::<Games>().get(&instance);
    game.start(pid, paths.game.clone());
    game.console.protect(&session.minecraft_token);
    tauri::async_runtime::spawn(async move {
        let capture = console::capture(&game.console, stdout, stderr, output);
        tokio::pin!(capture);
        let mut captured = false;
        let mut poll = tokio::time::interval(QUICK_PLAY_POLL);
        let code = loop {
            tokio::select! {
                () = &mut capture, if !captured => captured = true,
                status = child.wait() => break status.ok().and_then(|status| status.code()),
                () = game.killed() => {
                    eprintln!("[game] fermeture forcée de Minecraft ({instance})");
                    let _ = child.start_kill();
                }
                _ = poll.tick() => {
                    let joined = quick_play::joined_since(&log, started);
                    let in_world = pid.filter(|_| window_state).and_then(super::window_title::in_world);
                    titled |= in_world == Some(true);
                    let in_world = in_world.filter(|&now| now || titled);
                    app.state::<Presence>().follow(in_world, joined.as_ref());
                    if let Some(quick_play::Joined::Server(server)) = joined {
                        on_join(server);
                    }
                }
            }
        };
        // Fin de la sortie lue avant d'annoncer la fermeture : l'écran de plantage la montre. Un
        // processus lancé par le jeu peut garder ses sorties ouvertes, d'où la limite.
        if !captured {
            let _ = tokio::time::timeout(OUTPUT_GRACE, capture).await;
        }
        if let Some(quick_play::Joined::Server(server)) = quick_play::joined_since(&log, started) {
            on_join(server);
        }
        eprintln!("[game] Minecraft fermé ({instance}, code {code:?})");
        crate::servers::bridge::game_closed(&app, &instance);
        game.finish(code);
        app.state::<crate::history::History>().finish(&root, &instance, code);
        let _ = app.emit("game-exited", Exited { instance, code });
    });
    Ok(())
}

fn client_jar(paths: &Paths, version: &str) -> std::path::PathBuf {
    paths.versions.join(version).join(format!("{version}.jar"))
}

/// Le titre du jeu dit-il qu'une partie est ouverte (Minecraft 1.15 et suivantes) ? Même
/// principe que `has_graphics_backend` : on cherche le texte de cet état dans le client.
fn has_window_state(client_jar: &std::path::Path) -> bool {
    let Some(mut archive) = std::fs::File::open(client_jar).ok().and_then(|file| zip::ZipArchive::new(file).ok()) else { return false };
    let mut english = String::new();
    archive.by_name("assets/minecraft/lang/en_us.json").is_ok_and(|mut lang| lang.read_to_string(&mut english).is_ok()) && english.contains("\"title.multiplayer.other\"")
}

/// `--graphicsBackend` n'existe qu'à partir de Minecraft 26.2 : on cherche son type dans le client
/// plutôt que de comparer des numéros de version (instantanés compris).
fn has_graphics_backend(client_jar: &std::path::Path) -> bool {
    std::fs::File::open(client_jar).ok().and_then(|file| zip::ZipArchive::new(file).ok()).is_some_and(|mut archive| archive.by_name("net/minecraft/client/PreferredGraphicsApi.class").is_ok())
}

fn substitute(argument: &str, variables: &[(&str, String)]) -> String {
    variables
        .iter()
        .fold(argument.to_owned(), |argument, (name, value)| argument.replace(&format!("${{{name}}}"), value))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn openal_preserves_explicit_choices_and_other_runtimes() {
        let mut game: super::super::version::VersionJson = serde_json::from_value(serde_json::json!({
            "id": "1.14", "libraries": [{"name": "org.lwjgl:lwjgl-openal:3.2.1"}]
        })).unwrap();
        assert_eq!(openal_driver(&game, true, false), Some(("ALSOFT_DRIVERS", "dsound,")));
        assert_eq!(openal_driver(&game, true, true), None);
        assert_eq!(openal_driver(&game, false, false), None);
        game.java_version = Some(super::super::version::JavaVersion { component: "java-runtime-gamma".into() });
        assert_eq!(openal_driver(&game, true, false), None);
        game.java_version = None;
        game.libraries[0].name = "org.lwjgl.lwjgl:lwjgl:2.9.4".into();
        assert_eq!(openal_driver(&game, true, false), None);
    }

    #[test]
    fn refuses_dangerous_java_arguments() {
        assert!(validate_java_args("-Xmx4G -XX:+UseZGC -Dfoo=\"a b\"").is_ok());
        assert!(validate_java_args("").is_ok());
        assert!(validate_java_args("-Dfml.ignoreInvalidMinecraftCertificates=true -XX:+UnlockExperimentalVMOptions -Xss2M -Dpath.custom=x").is_ok());
        for bad in [
            "-XX:OnError=calc.exe",
            "-xx:onoutofmemoryerror=\"cmd /c x\"",
            "-javaagent:a.jar",
            "-AgentPath:x.dll",
            "-agentlib:jdwp=y",
            "-Xmx2G \"-XX:OnError=x y\"",
            "@C:\\args.txt",
            "-XX:VMOptionsFile=x.txt",
            "-XX:Flags=.hotspotrc",
            "-Xrunjdwp:transport=dt_socket",
            "-Xbootclasspath/a:evil.jar",
            "-Djava.system.class.loader=Evil",
            "-Djava.library.path=C:\\dll",
            "-Dorg.lwjgl.librarypath=/tmp",
            "-cp evil.jar",
            "-CLASSPATH evil.jar",
            "--class-path=evil.jar",
            "--module-path x",
            "--patch-module java.base=x.jar",
            "-jar evil.jar",
        ] {
            assert!(validate_java_args(bad).is_err(), "{bad}");
        }
        assert!(validate_java_args(&"a".repeat(2001)).is_err());
    }

    #[test]
    fn personal_games_open_the_menu_and_clover_keeps_quick_play() {
        let vanilla = serde_json::from_str(r#"{"id":"1.20.1","mainClass":"net.minecraft.client.main.Main","arguments":{"jvm":["-cp","${classpath}"],"game":["--gameDir","${game_directory}","--accessToken","${auth_access_token}",{"rules":[{"action":"allow","features":{"is_quick_play_multiplayer":true}}],"value":["--quickPlayMultiplayer","${quickPlayMultiplayer}"]}]}}"#).unwrap();
        let mut installation = Installation { java: "java".into(), vanilla, loader: None, classpath: vec!["client.jar".into()], logging_argument: None };
        let session = Session { profile: crate::auth::Profile { uuid: "test".into(), name: "Joueur".into(), skin: None, capes: vec![] }, minecraft_token: "synthetic-test-token".into(), expires_at: u64::MAX };
        let paths = Paths::from_root(std::env::temp_dir().join("clover-arguments"));
        let options = LaunchOptions { memory_mb: Some(4096), java_args: vec![], fullscreen: false, resolution: None, graphics_backend: None, enabled_mods: None, disabled_personal_mods: vec![], clover_mods: vec![] };
        let vanilla = build_arguments(&paths, &installation, &session, None, &options).unwrap();
        assert!(vanilla.contains(&"net.minecraft.client.main.Main".into()));
        assert!(!vanilla.contains(&"--quickPlayMultiplayer".into()));
        assert!(vanilla.contains(&paths.game.to_string_lossy().into_owned()));
        installation.loader = Some(serde_json::from_str(r#"{"id":"fabric-loader-test","mainClass":"net.fabricmc.loader.impl.launch.knot.KnotClient","arguments":{"jvm":["-Dfabric=true"]}}"#).unwrap());
        let fabric = build_arguments(&paths, &installation, &session, None, &options).unwrap();
        assert!(fabric.contains(&"net.fabricmc.loader.impl.launch.knot.KnotClient".into()));
        assert!(fabric.contains(&"-Dfabric=true".into()));
        assert!(!fabric.contains(&"--quickPlayMultiplayer".into()));
        assert!(!fabric.iter().any(|argument| argument.starts_with("-Dfabric.addMods=")));
        let options = LaunchOptions { clover_mods: vec![paths.clover_mods.join("cloverclient.jar"), paths.clover_mods.join("sodium.jar")], ..options };
        let clover = build_arguments(&paths, &installation, &session, Some(&QuickPlay::Server("play.clovergames.fr".into())), &options).unwrap();
        assert!(clover.windows(2).any(|pair| pair == ["--quickPlayMultiplayer", "play.clovergames.fr"]));
        assert!(!clover.iter().any(|argument| argument.contains("${")));
        let separator = if cfg!(windows) { ";" } else { ":" };
        let add_mods = format!("-Dfabric.addMods={}{separator}{}", options.clover_mods[0].display(), options.clover_mods[1].display());
        let main = clover.iter().position(|argument| argument == "net.fabricmc.loader.impl.launch.knot.KnotClient").unwrap();
        assert!(clover[..main].contains(&add_mods));
    }

    #[test]
    fn opens_a_world_only_where_the_version_allows_it() {
        let session = Session { profile: crate::auth::Profile { uuid: "test".into(), name: "Joueur".into(), skin: None, capes: vec![] }, minecraft_token: "synthetic-test-token".into(), expires_at: u64::MAX };
        let paths = Paths::from_root(std::env::temp_dir().join("clover-world"));
        let options = LaunchOptions { memory_mb: Some(4096), java_args: vec![], fullscreen: false, resolution: None, graphics_backend: None, enabled_mods: None, disabled_personal_mods: vec![], clover_mods: vec![] };
        let world = QuickPlay::World("Mon monde".into());
        let recent = serde_json::from_str(r#"{"id":"1.20.1","mainClass":"net.minecraft.client.main.Main","arguments":{"jvm":[],"game":[{"rules":[{"action":"allow","features":{"is_quick_play_singleplayer":true}}],"value":["--quickPlaySingleplayer","${quickPlaySingleplayer}"]},{"rules":[{"action":"allow","features":{"is_quick_play_multiplayer":true}}],"value":["--quickPlayMultiplayer","${quickPlayMultiplayer}"]}]}}"#).unwrap();
        let installation = Installation { java: "java".into(), vanilla: recent, loader: None, classpath: vec![], logging_argument: None };
        let arguments = build_arguments(&paths, &installation, &session, Some(&world), &options).unwrap();
        assert!(arguments.windows(2).any(|pair| pair == ["--quickPlaySingleplayer", "Mon monde"]));
        assert!(!arguments.contains(&"--quickPlayMultiplayer".into()));
        let old = serde_json::from_str(r#"{"id":"1.19.4","mainClass":"net.minecraft.client.main.Main","arguments":{"jvm":[],"game":["--gameDir","${game_directory}"]}}"#).unwrap();
        let installation = Installation { java: "java".into(), vanilla: old, loader: None, classpath: vec![], logging_argument: None };
        assert!(matches!(build_arguments(&paths, &installation, &session, Some(&world), &options), Err(GameError::NoWorldQuickPlay)));
        let server = |address: &str| build_arguments(&paths, &installation, &session, Some(&QuickPlay::Server(address.into())), &options).unwrap();
        assert!(server("127.0.0.1:25599").windows(4).any(|w| w == ["--server", "127.0.0.1", "--port", "25599"]));
        assert!(server("play.clovergames.fr").windows(2).any(|w| w == ["--server", "play.clovergames.fr"]));
        assert!(!server("play.clovergames.fr").contains(&"--port".into()));
    }

    #[test]
    fn window_size_and_graphics_api_only_where_the_client_knows_it() {
        let root = std::env::temp_dir().join(format!("clover-window-{}", rand::random::<u64>()));
        let paths = Paths::from_root(root.clone());
        std::fs::create_dir_all(paths.versions.join("26.2")).unwrap();
        let mut jar = zip::ZipWriter::new(std::fs::File::create(paths.versions.join("26.2/26.2.jar")).unwrap());
        jar.start_file("net/minecraft/client/PreferredGraphicsApi.class", zip::write::SimpleFileOptions::default()).unwrap();
        jar.finish().unwrap();
        let session = Session { profile: crate::auth::Profile { uuid: "test".into(), name: "Joueur".into(), skin: None, capes: vec![] }, minecraft_token: "synthetic-test-token".into(), expires_at: u64::MAX };
        let options = LaunchOptions { memory_mb: None, java_args: vec![], fullscreen: false, resolution: Some((1280, 720)), graphics_backend: Some("vulkan"), enabled_mods: None, disabled_personal_mods: vec![], clover_mods: vec![] };
        let arguments = |id: &str| {
            let vanilla = serde_json::from_str(&format!(r#"{{"id":"{id}","mainClass":"net.minecraft.client.main.Main","arguments":{{"jvm":[],"game":[]}}}}"#)).unwrap();
            build_arguments(&paths, &Installation { java: "java".into(), vanilla, loader: None, classpath: vec![], logging_argument: None }, &session, None, &options).unwrap()
        };
        let recent = arguments("26.2");
        assert!(recent.windows(4).any(|window| window == ["--width", "1280", "--height", "720"]));
        assert!(recent.windows(2).any(|pair| pair == ["--graphicsBackend", "vulkan"]));
        let old = arguments("1.21.11");
        assert!(old.windows(4).any(|window| window == ["--width", "1280", "--height", "720"]));
        assert!(!old.contains(&"--graphicsBackend".into()));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn window_state_only_where_the_client_writes_it() {
        let root = std::env::temp_dir().join(format!("clover-state-{}", rand::random::<u64>()));
        std::fs::create_dir_all(&root).unwrap();
        let client = |name: &str, lang: (&str, &str)| {
            let path = root.join(name);
            let mut jar = zip::ZipWriter::new(std::fs::File::create(&path).unwrap());
            jar.start_file(lang.0, zip::write::SimpleFileOptions::default()).unwrap();
            std::io::Write::write_all(&mut jar, lang.1.as_bytes()).unwrap();
            jar.finish().unwrap();
            path
        };
        assert!(has_window_state(&client("1.21.11.jar", ("assets/minecraft/lang/en_us.json", r#"{"title.multiplayer.other": "Multiplayer (3rd-party Server)"}"#))));
        assert!(!has_window_state(&client("1.13.2.jar", ("assets/minecraft/lang/en_us.json", r#"{"title.singleplayer": "Singleplayer"}"#))));
        assert!(!has_window_state(&client("1.8.9.jar", ("assets/minecraft/lang/en_US.lang", "menu.quit=Quit Game"))));
        assert!(!has_window_state(&root.join("absent.jar")));
        std::fs::remove_dir_all(root).unwrap();
    }

    #[test]
    fn quoted_java_arguments_stay_in_one_piece() {
        assert_eq!(split_arguments(r#"-Dx="a b" -Dy=C:\java\agent.jar  -Xss2M"#), ["-Dx=a b", r"-Dy=C:\java\agent.jar", "-Xss2M"]);
        assert_eq!(java_arguments(false, r#"-Dx="a b""#, ""), ["-Dx=a b"]);
    }

    #[test]
    fn optimized_java_arguments_give_way_to_a_chosen_collector() {
        let optimized = java_arguments(true, "-Dfile.encoding=UTF-8", "");
        assert_eq!(optimized.len(), OPTIMIZED_JAVA_ARGS.len() + 1);
        assert_eq!(optimized.last().map(String::as_str), Some("-Dfile.encoding=UTF-8"));
        assert_eq!(java_arguments(false, "", " -Xss2M "), ["-Xss2M"]);
        assert_eq!(java_arguments(true, "", "-XX:+UseZGC"), ["-XX:+UseZGC"]);
    }

    #[test]
    fn substitutes_every_placeholder() {
        let variables = [("natives_directory", "C:/n".to_owned()), ("launcher_name", "clover".to_owned())];
        assert_eq!(substitute("-Djava.library.path=${natives_directory}/java", &variables), "-Djava.library.path=C:/n/java");
        assert_eq!(substitute("${launcher_name}-${launcher_name}", &variables), "clover-clover");
        assert_eq!(substitute("${unknown}", &variables), "${unknown}");
    }
}
