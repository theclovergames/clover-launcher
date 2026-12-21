# Clover Launcher

Le launcher de [Clover Games](https://clovergames.fr), un serveur Minecraft Java francophone.

Un clic sur « Jouer » installe la version de Minecraft du serveur, avec Fabric et les mods choisis
par le joueur, puis lance le jeu. On peut aussi y garder ses propres instances, Vanilla ou moddées.

Téléchargement : [clovergames.fr/launcher](https://clovergames.fr/launcher) (Windows, macOS,
Linux et Microsoft Store).

## Ce qu'il sait faire

- Connexion avec un compte Microsoft, plusieurs comptes possibles.
- Une instance Clover Games qui suit le serveur : version, loader, mods et modes arrivent par un
  manifeste signé. Quand le serveur change de version, le launcher suit sans mise à jour.
- Des instances personnelles Vanilla, Fabric, Forge et NeoForge, avec un dossier de jeu partagé ou
  séparé.
- Découvrir : mods (Modrinth et CurseForge), shaders, packs de ressources, datapacks et modpacks
  (Modrinth), ainsi que mondes (CurseForge), avec une page par projet. Import des modpacks `.mrpack` et CurseForge, export
  d'une instance en `.mrpack`.
- Reprise des installations du launcher officiel, de Modrinth App, de Prism Launcher, de MultiMC et
  de CurseForge.
- Serveurs Vanilla, Paper, Fabric, Forge, NeoForge ou modpack Modrinth hébergés sur le PC du
  joueur, avec console (historique et complétion), réglages, sauvegardes, éditeur de fichiers,
  adresse publique directe par la box (UPnP), code d'invitation en pair à pair quand elle n'ouvre
  pas le port, et « Rejoindre » en un clic.
- Skins et capes, console du jeu, partage du journal pour le support, notifications du site,
  statut Discord.
- Liens `clover://play/<mode>` : un bouton du site lance directement un mode.

L'historique des versions est dans [CHANGELOG.md](CHANGELOG.md).

## Compatibilité du mod Clover

Le type **Clover** est disponible à la création pour toutes les versions stables. Sur la version
exacte du serveur, il suit les mises à jour de Clover Games et son catalogue de mods. Sur les
autres versions, il garde la version choisie et active le client Clover intégré.

Pour une instance Vanilla, Fabric, Forge ou NeoForge, **Mod Clover** est désactivé par défaut.
Tu peux l'activer à la création ou dans
les réglages de l'instance, puis relancer le jeu. Le choix reste propre à cette instance,
y compris si plusieurs instances partagent le même dossier.

Seules les versions **stables** de Minecraft Java sont éligibles. Les snapshots, préversions,
RC, alpha et bêta restent jouables sans le mod intégré. Quilt est exclu.

| Instance | Versions ciblées | Fonctions |
| --- | --- | --- |
| Vanilla | 1.0 à 1.2.5 | FPS et zoom local sous OpenGL |
| Vanilla ou Fabric | 1.3.1 à 1.6.4 | HUD, profils locaux et zoom |
| Vanilla ou Fabric | 1.7.2 à 1.13.2 | Les mêmes fonctions, plus la présence et le trèfle |
| Vanilla ou Fabric | 1.14 à 1.21.11 et 26.1 à 26.4 | Interface, HUD, zoom, comptes, amis et garde-robe |
| Forge ou NeoForge | Avant la 1.20.5, selon la disponibilité du chargeur | FPS et zoom local sous OpenGL |
| Forge ou NeoForge | 1.20.5 à 1.21.11 et 26.1 à 26.4 | Mêmes fonctions que la variante Fabric correspondante |

En Vanilla, l'activation du mod natif utilise Fabric en arrière-plan. Sans variante native,
le launcher charge un module Java local au démarrage du jeu. Il affiche les FPS et agrandit
le centre de l'image avec **C** et la molette, viseur compris. **F1** masque le compteur.
Ce mode demande OpenGL 3 et ne communique pas avec les comptes du launcher. Vérifie que le
serveur l'autorise. Les mods que tu as installés manuellement restent sous ton contrôle.

Avec le mod natif, **Maj droite** ouvre les réglages en partie. **C** active le zoom et la molette règle son
intensité. Sur les anciennes versions, seuls les indicateurs disponibles apparaissent.
Jusqu'à la 26.3, les préférences sont dans `config/clover-interface-classique.json`.
La 26.4 conserve `config/clover-interface.json` et ses raccourcis personnalisés.
Dans la garde-robe, un clic essaie une apparence et **Appliquer** l'envoie au compte de la partie.

## Interface complète sur Minecraft 26.4

Dans une instance personnelle avec le mod Clover, **Maj droite** ouvre les réglages. Clique
sur une carte pour voir son aperçu et régler sa taille, sa couleur et son fond. L’interrupteur
active ou masque l’indicateur. Survole un réglage pour l’ajouter aux favoris avec le cœur.
Dans **Modifier le HUD**,
déplace-le à la souris ou avec les flèches. La molette règle sa taille et Tab masque les commandes.
**F1** masque le HUD. Les restrictions de débogage du serveur restent prioritaires.

Clique sur **FPS** pour ajouter la courbe au compteur. **Touches** réunit les déplacements, le
saut et les clics par seconde de chaque bouton de la souris. **Auto** suit tes raccourcis Minecraft.
Tu peux aussi choisir **ZQSD**, **WASD** ou **Souris seule**. L’aperçu utilise des valeurs
d’exemple et reflète tes réglages même si l’indicateur est désactivé.

Dans **Modifier le HUD**, essaie **PvP Soup**, **Survie** ou **Duel**. **Annuler** à côté des
préréglages restaure ta disposition de départ. **Enregistrer** applique la disposition au profil
ouvert. Le profil temporaire **Capture** garde le HUD masqué.

| Raccourci par défaut | Action |
| --- | --- |
| Ctrl + Maj droite, puis 1, 2, 3 ou 4 | Choisir Survie, Compétition, Entre amis ou Capture |
| Ctrl + Maj droite, puis 0 | Retrouver la disposition personnelle |
| C + molette | Zoomer ou dézoomer sans changer de case dans la barre d'objets |
| F2 en mode Capture | Prendre une photo et restaurer le profil précédent |

Dans **Profils**, l'association à un serveur est facultative. L'import et l'export par
presse-papiers concernent seulement la disposition et le viseur. La confidentialité masque
la position et les informations sociales du HUD Clover. Vérifie les éléments des autres mods
dans **Captures** avant de copier une image. Clover ne l'envoie à personne.

Dans **Amis**, ouvre une conversation de groupe en partie. **Repère** propose d'envoyer un
point fixe avec sa dimension. Les destinataires qui jouent dans le même monde peuvent cliquer
sur **Suivre**. Le guidage s'arrête à l'arrivée, à la déconnexion ou après dix minutes.
Les coordonnées restent dans l'historique du groupe.

Dans **Garde-robe**, essaie un skin et une cape, puis garde l'ensemble sous un nom dans
**Tenues**. Les tenues sont locales et séparées par compte. Seul **Appliquer** modifie
l'apparence du compte Minecraft indiqué.

## Développer

Il faut :

- Node.js 24 et npm ;
- Rust stable (`rustup`), avec les outils de compilation C++ de Visual Studio sous Windows ;
- sous Linux, les dépendances système de Tauri 2 (`webkit2gtk-4.1`, voir la documentation Tauri).

```bash
npm install
npm run tauri dev        # launcher en développement, rechargé à chaque modification
npm run tauri build      # installeurs de la plateforme courante
npm run install:local    # Windows : construit l'installeur et met à jour le launcher installé
cd src-tauri && cargo test && cargo clippy --all-targets
npx tsc --noEmit
npm test
```

Les données du joueur vivent dans `~/.cloverlauncher/` : le jeu dans `game/`, sa sortie dans
`logs/game-output.log`, les instances personnelles dans `instances/<id>/`. Java, les bibliothèques
et les assets sont partagés entre instances.

## Le manifeste

Le manifeste décrit ce que le serveur fait tourner. Ses sources sont dans `manifest/<canal>.json` ;
le script résout les mods sur Modrinth, fige leurs empreintes, puis signe le tout.

```bash
CLOVER_MANIFEST_KEY="/chemin/vers/clé-du-manifeste.pem" npm run manifest -- build prod

# Lancer le launcher sur un manifeste local (la signature reste vérifiée)
CLOVER_MANIFEST_DIR=manifest/dist/prod npm run tauri dev
```

En production, le manifeste est publié par la CI : Actions › Manifeste › Run workflow.

## Publier une version

1. Monter `version` dans `src-tauri/Cargo.toml`, puis `npm version <x.y.z> --no-git-tag-version` : la CI
   refuse un tag si `Cargo.toml` et `package.json` diffèrent.
2. Déplacer la section « Pas encore publié » de [CHANGELOG.md](CHANGELOG.md) sous le nouveau
   numéro, avec la date.
3. Committer, puis pousser le tag : `git tag v0.5.0 && git push origin v0.5.0`.
4. La CI (`.github/workflows/release.yml`) construit Windows, macOS et Linux, signe les paquets de
   mise à jour et les publie sur `cdn.clovergames.fr/launcher/prod/`, avec `latest.json` pour la
   mise à jour automatique et `downloads.json` pour la page de téléchargement du site.

La CI produit aussi le paquet MSIX du Microsoft Store (artefact `msix-store`). En local, après
`npm run tauri build` : `node scripts/msix.mjs`.

Les clés privées ne sont jamais dans le dépôt. La CI les lit dans ses secrets :
`TAURI_SIGNING_PRIVATE_KEY`, `CLOVER_MANIFEST_KEY`, `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID` et
`R2_SECRET_ACCESS_KEY`. Seules les clés publiques sont dans le code. La clé de l'API CurseForge
reste dans les secrets du relais `relay/` (Worker Cloudflare sur `curseforge.clovergames.fr`) : le
launcher n'en embarque aucune. Workers Builds le déploie à chaque push sur `main` qui touche
`relay/` : merger un changement du relais, c'est le mettre en production. À la main, depuis
`relay/` : `npx wrangler deploy`, et `npx wrangler secret put CURSEFORGE_API_KEY` pour changer la clé.

## Sécurité

- Le jeton Minecraft reste dans le cœur Rust : il ne passe jamais à l'interface et ne quitte pas
  l'ordinateur du joueur. Il est masqué dans la console et dans les journaux partagés.
- Le launcher refuse un manifeste qui n'est pas signé par Clover Games, et vérifie l'empreinte de
  chaque fichier téléchargé.
- Les rapports de plantage ne partent qu'avec l'accord du joueur.

Une faille à signaler ? Passe par « Report a vulnerability » dans l'onglet Security du dépôt
plutôt que par une issue publique.

## Structure

| Chemin | Rôle |
|---|---|
| `src/` | Interface (React et TypeScript) |
| `src-tauri/src/auth.rs` | Connexion Microsoft, Xbox puis Minecraft ; jetons dans le coffre du système |
| `src-tauri/src/game/` | Manifeste, installation de Java, de Minecraft, des loaders et des mods, lancement |
| `src-tauri/src/instances.rs` | Instances, leurs dossiers et les versions officielles |
| `manifest/` | Sources du manifeste et script de résolution et de signature |
| `mod/` | Mod Fabric du serveur, installé avec l'instance Clover Games |
| `relay/` | Relais de l'API CurseForge (Worker Cloudflare), qui garde la clé hors du launcher |
| `scripts/` | Installation locale, paquet MSIX, publication et images Steam |

## Licence

Tous droits réservés. Le code est public pour qu'on puisse le lire et vérifier ce que fait le
launcher, mais il n'est pas sous licence libre : le réutiliser, le modifier ou le redistribuer
demande un accord écrit.

Les éléments tiers gardent leur licence : la police Monocraft est sous licence SIL Open Font
(`src/assets/fonts/Monocraft-OFL.txt`), les visuels des versions viennent de Mojang
(`src/assets/versions/SOURCES.md`).

Minecraft est une marque de Mojang AB. Clover Launcher n'est pas un produit officiel Minecraft et
n'est ni approuvé par Mojang ou Microsoft, ni associé à eux.
