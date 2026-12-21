package fr.clovergames.client.ui;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import fr.clovergames.client.Accounts;
import fr.clovergames.client.Chat;
import fr.clovergames.client.Compat;
import fr.clovergames.client.Friends;
import fr.clovergames.client.Terms;
import fr.clovergames.client.Wardrobe;
import fr.clovergames.client.mixin.JoinAccessor;
import java.io.File;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.function.Consumer;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.multiplayer.JoinMultiplayerScreen;
import net.minecraft.client.server.IntegratedServer;
import net.minecraft.world.Difficulty;
import net.minecraft.world.level.GameType;

/**
 * Menu Clover, ouvert depuis la barre en haut à droite du menu pause et de l'écran titre : une
 * page par bouton (Amis, Héberger, Captures, Garde-robe), fenêtres par-dessus (réglages du monde,
 * invitations, capture en grand, confirmation). La logique et le dessin sont communs ;
 * `CloverScreen` les branche sur l'API d'écran de chaque version.
 */
public final class CloverMenu {
    /** Pages du menu, chacune ouverte seule par son bouton de la barre. */
    public enum Tab {
        FRIENDS("friends", "Amis"), HOST("host", "Héberger"), CAPTURES("picture", "Captures"), WARDROBE("shirt", "Garde-robe"), ACCOUNT("clover", "Compte"),
        INTERFACE("controls", "Interface Clover");

        final String icon;
        /** Nom du bouton, lu aussi par la narration. */
        public final String label;

        Tab(String icon, String label) {
            this.icon = icon;
            this.label = label;
        }
    }

    /** `MENU` (clic droit sur un ami ou un groupe) et `STATUS` (choix du statut) : menus surgissants, sans voile. */
    private enum Dialog { CONFIRM, SETTINGS, INVITE, PICTURE, RULES, ADD, GROUP, MENU, STATUS }

    /**
     * Ligne d'un menu surgissant : pastille de statut (`dot`, 0 : aucune), précision en dessous
     * (`hint`, ou aucune), rouge si `danger`, grisée sans `run`.
     */
    private static final class Item {
        final String label, hint;
        final int dot;
        final boolean danger, checked;
        final Runnable run;

        Item(String label, int dot, boolean danger, boolean checked, String hint, Runnable run) {
            this.label = label;
            this.dot = dot;
            this.danger = danger;
            this.checked = checked;
            this.hint = hint;
            this.run = run;
        }
    }

    /** Confirmation : titre, deux lignes, bouton rouge ; « Annuler » revient à `back`. */
    private static final class Confirm {
        final String title, line, detail, action;
        final Runnable run;
        final Dialog back;
        final String icon;

        Confirm(String title, String line, String detail, String action, Runnable run, Dialog back) {
            this(title, line, detail, action, run, back, "x");
        }

        Confirm(String title, String line, String detail, String action, Runnable run, Dialog back, String icon) {
            this.title = title;
            this.icon = icon;
            this.line = line;
            this.detail = detail;
            this.action = action;
            this.run = run;
            this.back = back;
        }
    }

    private static final int M = 6, ROW = 26, SECTION = 14, INVITE_ROW = 22;
    private static final int THUMB_W = 80, THUMB_H = 45;
    private static final int CARD_W = 58, CARD_H = 96;
    private static final String[] WARDROBE_TABS = {"Skins", "Capes"};
    private static final GameType[] MODES = {GameType.SURVIVAL, GameType.CREATIVE, GameType.ADVENTURE, GameType.SPECTATOR};
    private static final String[] MODE_LABELS = {"Survie", "Créatif", "Aventure", "Spectateur"};
    private static final Difficulty[] DIFFICULTIES = {Difficulty.PEACEFUL, Difficulty.EASY, Difficulty.NORMAL, Difficulty.HARD};
    private static final String[] DIFFICULTY_LABELS = {"Paisible", "Facile", "Normale", "Difficile"};
    private static final int QUERY_MAX = 16, POP_ROW = 16;
    /** Groupe d'amis, comme le vérifie le site : un nom de 32 caractères, 2 à 9 amis avec soi. */
    private static final int GROUP_NAME_MAX = 32, GROUP_MIN = 2, GROUP_MAX = 9;
    /** Statuts qu'on peut se choisir, comme dans le launcher et sur le site. */
    private static final String[] STATUSES = {"online", "busy", "away", "invisible"};
    private static final String[] STATUS_LABELS = {"En ligne", "Occupé", "Absent", "Invisible"};
    private static final String[] STATUS_HINTS = {null, "Pas de son ni de bulle", null, "Hors ligne pour tes amis"};
    private static final long[] DURATIONS = {15 * 60_000L, 3_600_000L, 8 * 3_600_000L, 24 * 3_600_000L, 72 * 3_600_000L, 0};
    private static final String[] DURATION_LABELS = {"Pendant 15 minutes", "Pendant 1 heure", "Pendant 8 heures", "Pendant 24 heures", "Pendant 3 jours", "Jusqu'à ce que je le change"};
    /** Pseudo Minecraft, comme le vérifie le site. */
    private static final String PLAYER_NAME = "[A-Za-z0-9_]{3,16}";
    private static final int KEY_ENTER = 257, KEY_BACKSPACE = 259, KEY_RIGHT = 262, KEY_LEFT = 263, KEY_KP_ENTER = 335;

    private final Minecraft minecraft = Minecraft.getInstance();
    private final Screen parent;
    private final Friends.Publish publish;
    /** `setScreen` de la version (dans `minecraft.gui` depuis 26.2). */
    private final Consumer<Screen> show;
    private final Ui.Hits hits = new Ui.Hits();
    private Tab tab;
    private long copiedAt;
    /** Premier élément (ou rangée) affiché de l'onglet. */
    private int scroll;
    /** Garde-robe : onglet Capes plutôt que Skins. */
    private boolean capeTab;
    private Wardrobe.Skin trialSkin;
    private String trialCape;
    private Dialog dialog;
    /** Cases de la fenêtre des conditions : âge, CGU et politique lues. */
    private boolean ageOk, readOk;
    /** Règles du chat cochées, et la conversation qui s'ouvrira une fois acceptées. */
    private boolean rulesOk;
    private Runnable afterRules;
    private Confirm confirm;
    /** Réglages du monde choisis, en indices de `MODES` et `DIFFICULTIES`. */
    private int mode, difficulty;
    private boolean commands;
    /** Recherche et défilement de la fenêtre d'invitation. */
    private String query = "";
    private int inviteScroll;
    /** Recherche de la page Amis. */
    private String search = "";
    /** Fenêtre « Ajouter un ami » : pseudo tapé, réponse du site (`addError` : refus), envoi en cours. */
    private String addName = "", addResult;
    private boolean addError, adding;
    /** Ami ou groupe du menu du clic droit, statut dont on choisit la durée, et l'angle des menus surgissants. */
    private Friends.Friend menuFor;
    private Friends.Group menuGroup;
    private String statusPick;
    private int popX, popY;
    /** Dernier clic, où s'ouvre le menu du clic droit. */
    private int clickX, clickY;
    /** Joueurs (UUID) dont une action attend le site : leurs boutons sont inertes. */
    private final Set<String> pending = new HashSet<>();
    /** Échec d'une action, affiché quelques secondes en bas de la page Amis. */
    private String notice;
    private long noticeAt;
    /** Fenêtre « Nouveau groupe » : nom, amis cochés (UUID), défilement, refus du site, création en cours. */
    private String groupName = "", groupError;
    private final Set<String> groupPicks = new HashSet<>();
    private int groupScroll;
    private boolean creating;
    /** Conversation ouverte dans la page Amis (un ami ou un groupe), son brouillon, et les messages sautés depuis le bas. */
    private Friends.Friend chatWith;
    private Friends.Group chatGroup;
    private String draft = "";
    private int chatScroll;
    java.util.function.Supplier<Meeting> location;
    Consumer<Meeting> follow;
    java.util.function.BiConsumer<File, Consumer<String>> copyPicture;
    private String copyStatus;
    /** Captures, plus récentes d'abord, et celle ouverte en grand. */
    private List<File> captures = Collections.emptyList();
    private int picture;

    public CloverMenu(Screen parent, Friends.Publish publish, Consumer<Screen> show) {
        this.parent = parent;
        this.publish = publish;
        this.show = show;
        Friends.refresh(() -> {});
        Terms.check();
        Terms.checkChat();
        select(next != null ? next : Tab.FRIENDS);
        next = null;
    }

    /** Page du prochain menu ouvert : celle du bouton cliqué. */
    private static Tab next;

    public static void openNext(Tab page) {
        next = page;
    }

    static boolean takeInterface() {
        if (next != Tab.INTERFACE) return false;
        next = null;
        return true;
    }

    boolean fittingRoom() {
        return tab == Tab.WARDROBE && Terms.accepted() == Boolean.TRUE && !Accounts.changing();
    }

    /** Boutons de la barre, de droite à gauche ; Héberger seulement dans un monde solo. */
    public static List<Tab> nav(boolean solo, boolean wardrobe) {
        List<Tab> pages = new ArrayList<>(Arrays.asList(Tab.ACCOUNT, Tab.FRIENDS));
        // Écran titre avec le modèle du joueur : la garde-robe est sous lui.
        if (wardrobe) pages.add(Tab.WARDROBE);
        pages.add(Tab.CAPTURES);
        if (solo) pages.add(Tab.HOST);
        pages.add(Tab.INTERFACE);
        return pages;
    }

    /** Largeur du bouton de `page` dans la barre : carré, sauf Compte (tête et pseudo). */
    public static int entryWidth(Tab page) {
        return page == Tab.ACCOUNT ? 34 + Minecraft.getInstance().font.width(player()) : ENTRY_SIZE;
    }

    private static String player() {
        return Minecraft.getInstance().getUser().getName();
    }

    /** Côté des boutons de la barre, et leur écart. */
    public static final int ENTRY_SIZE = 20, ENTRY_GAP = 4;

    /**
     * Bouton de la barre : bloc carré et icône ; au survol, son nom dessous, aligné à droite. Amis :
     * le nombre d'amis joignables en pastille rouge sur le coin.
     */
    public static void entry(Canvas c, int x, int y, int w, int h, boolean hover, Tab page) {
        Ui ui = new Ui.Hits().frame(c, -1, -1);
        ui.block(x, y, w, h, hover, true);
        int ty = y + (h - 8) / 2;
        if (page == Tab.ACCOUNT) {
            ui.head(player(), x + 6, ty - 1, 1, 0);
            ui.label(player(), x + 19, ty, true);
            // Flèche du menu déroulant, retournée quand il est ouvert.
            for (int i = 0; i < 3; i++) {
                int row = accountsOpen ? 2 - i : i;
                c.fill(x + w - 10 + i, ty + 2 + row, x + w - 5 - i, ty + 3 + row, Ui.TEXT);
            }
        } else if (w > h) {
            // Bouton large (garde-robe sous le joueur) : icône puis nom.
            int lw = 12 + c.width(page.label);
            ui.glyph(page.icon, x + (w - lw) / 2, ty, true);
            ui.label(page.label, x + (w - lw) / 2 + 12, ty, true);
        } else {
            ui.glyph(page.icon, x + (w - 8) / 2, ty, true);
        }
        int count = page == Tab.FRIENDS ? Friends.joinable() : 0;
        if (count > 0) {
            String n = count > 99 ? "99+" : String.valueOf(count);
            int bw = c.width(n) + 5;
            c.fill(x + w + 2 - bw, y - 2, x + w + 2, y + 9, Ui.BERRY);
            c.text(n, x + w + 5 - bw, y, Ui.PAPER, false);
        }
        // Après le rendu de l'écran, sinon le logo de l'écran titre passe par-dessus.
        if (hover && w == h) queuedTip = () -> c.above(() -> tip(ui, page.label, x + w - ui.c.width(page.label) - 10, y + h + 4));
    }

    /** Menu du bouton Compte (ouvert sous lui), compte dont le retrait attend confirmation. */
    private static boolean accountsOpen;
    private static String removing;
    private static final Ui.Hits ACCOUNT_HITS = new Ui.Hits();
    /** Cadre du menu au dernier rendu : un clic dedans ne passe pas aux boutons du jeu dessous. */
    private static int menuX0, menuY0, menuX1, menuY1;
    private static final int MENU_W = 170, MENU_ROW = 18;

    public static boolean accountsOpen() {
        return accountsOpen;
    }

    /** Ouvre ou ferme le menu du bouton Compte. */
    public static void toggleAccounts() {
        accountsOpen = !accountsOpen;
        removing = null;
        menuY1 = menuY0;
        if (accountsOpen) Accounts.refresh();
    }

    /** Refait l'écran du bouton Compte (barre et modèle du joueur), posé par l'écran qui l'affiche. */
    private static Runnable relayout;

    public static void relayout(Runnable action) {
        relayout = action;
    }

    /** Compte de la partie changé : l'écran du menu, s'il est encore ouvert, suit le nouveau compte. */
    public static void accountChanged() {
        Terms.check();
        Terms.checkChat();
        refreshAvatar();
    }

    public static void refreshAvatar() {
        if (relayout != null) relayout.run();
    }

    public static void closeAccounts() {
        accountsOpen = false;
        removing = null;
        menuY1 = menuY0;
    }

    /**
     * Menu des comptes, aligné à droite sur `right`, sous `y` : un clic sur un compte y passe la
     * partie, « × » le retire (après confirmation), dernière ligne pour en ajouter un.
     */
    public static void accounts(Canvas c, int right, int y, int mouseX, int mouseY) {
        Ui ui = ACCOUNT_HITS.frame(c, mouseX, mouseY);
        List<Accounts.Account> accounts = Accounts.accounts();
        String busy = Accounts.busy(), note = Accounts.note(), error = Accounts.error();
        int x = right - MENU_W, rows = error != null || !Accounts.loaded() ? 1 : accounts.size() + 1;
        List<String> lines = note == null ? Collections.emptyList() : ui.wrap(note, MENU_W - 12);
        int h = 6 + rows * MENU_ROW + (error == null && Accounts.loaded() ? 3 : 0) + lines.size() * 10 + (lines.isEmpty() ? 0 : 4);
        menuX0 = x;
        menuY0 = y;
        menuX1 = right;
        menuY1 = y + h;
        ui.ring(x, y, MENU_W, h, Ui.INK);
        ui.inside(x, y, MENU_W, h, Ui.BARK);
        int ry = y + 3;
        if (error != null || !Accounts.loaded()) {
            String text = error != null ? error : "Chargement des comptes…";
            ui.c.text(ui.fit(text, MENU_W - 12), x + 6, ry + 5, error != null ? Ui.BERRY : Ui.LICHEN, false);
            ry += MENU_ROW;
        } else {
            for (Accounts.Account account : accounts) {
                accountRow(ui, account, x, ry, busy);
                ry += MENU_ROW;
            }
            ui.hline(x + 4, x + MENU_W - 4, ry + 1, Ui.ROOT);
            ry += 3;
            boolean adding = Accounts.ADD.equals(busy);
            boolean hover = busy == null && ui.area(x + 2, ry, MENU_W - 4, MENU_ROW, click(Accounts::add));
            if (hover) ui.c.fill(x + 2, ry, x + MENU_W - 2, ry + MENU_ROW, Ui.MOSS);
            ui.icon("plus", x + 7, ry + 5, adding ? Ui.alpha(Ui.LEAF_HI, Ui.pulse()) : Ui.LEAF_HI, 1);
            if (adding) {
                // Connexion restée sans retour du navigateur : on peut l'abandonner et recommencer.
                int cw = ui.c.width("Annuler"), cx = x + MENU_W - 6 - cw;
                boolean overCancel = ui.area(cx - 2, ry, cw + 4, MENU_ROW, click(Accounts::cancelAdd));
                ui.c.text(ui.fit("Connexion dans le navigateur…", cx - x - 26), x + 20, ry + 5, Ui.PAPER, false);
                ui.c.text("Annuler", cx, ry + 5, overCancel ? Ui.GOLD_TOP : Ui.BERRY, false);
            } else {
                ui.c.text("Ajouter un compte", x + 20, ry + 5, busy == null ? Ui.PAPER : Ui.LICHEN, false);
            }
            ry += MENU_ROW;
        }
        for (int i = 0; i < lines.size(); i++) ui.c.text(lines.get(i), x + 6, ry + 2 + i * 10, Accounts.noteError() ? Ui.BERRY : Ui.LEAF_HI, false);
    }

    private static void accountRow(Ui ui, Accounts.Account account, int x, int y, String busy) {
        boolean inGame = Accounts.inGame(account), mine = account.uuid.equals(busy);
        int right = x + MENU_W - 6;
        if (account.uuid.equals(removing)) {
            // Confirmation sur la ligne : « Retirer ? Oui Non ».
            int no = right - ui.c.width("Non"), yes = no - 8 - ui.c.width("Oui");
            boolean overNo = ui.area(no - 2, y, ui.c.width("Non") + 4, MENU_ROW, click(() -> removing = null));
            boolean overYes = ui.area(yes - 2, y, ui.c.width("Oui") + 4, MENU_ROW, click(() -> {
                removing = null;
                Accounts.remove(account);
            }));
            ui.c.text(ui.fit("Retirer " + account.name + " ?", yes - x - 14), x + 6, y + 5, Ui.PAPER, false);
            ui.c.text("Oui", yes, y + 5, overYes ? Ui.GOLD_TOP : Ui.BERRY, false);
            ui.c.text("Non", no, y + 5, overNo ? Ui.GOLD_TOP : Ui.PAPER, false);
            return;
        }
        boolean removable = !inGame && !account.active && busy == null;
        boolean overRemove = removable && ui.area(right - 9, y + 3, 12, 12, click(() -> removing = account.uuid));
        // Sur le compte en jeu, le clic recharge sa session (jeton renouvelé par le launcher).
        boolean hover = busy == null && ui.area(x + 2, y, MENU_W - 4, MENU_ROW, click(() -> Accounts.use(account)));
        String status = mine ? (inGame ? "" : "…") : inGame ? (hover ? "Recharger" : "En jeu") : null;
        if (hover) ui.c.fill(x + 2, y, x + MENU_W - 2, y + MENU_ROW, Ui.MOSS);
        ui.head(account.name, x + 7, y + 5, 1, inGame ? Ui.LEAF : 0);
        int nameRoom = MENU_W - 24 - (status != null ? ui.c.width(status) + 8 : removable ? 14 : 0);
        ui.c.text(ui.fit(account.name, nameRoom), x + 20, y + 5, mine ? Ui.alpha(Ui.PAPER, Ui.pulse()) : Ui.PAPER, false);
        if (status != null) ui.c.text(status, right - ui.c.width(status), y + 5, Ui.LEAF_HI, false);
        else if (removable && (hover || overRemove)) ui.icon("x", right - 7, y + 5, overRemove ? Ui.BERRY : Ui.LICHEN, 1);
    }

    /** Menu des comptes et info-bulle de la barre, à dessiner à la fin de l'écran en cours. */
    private static Runnable queued, queuedTip;

    public static void queueAccounts(Canvas canvas, int right, int y, int mouseX, int mouseY) {
        queued = () -> canvas.above(() -> accounts(canvas, right, y, mouseX, mouseY));
    }

    /** Fin du rendu de l'écran : info-bulle de la barre et menu des comptes par-dessus tout le reste. */
    public static void drawQueued() {
        Runnable tip = queuedTip, draw = queued;
        queuedTip = queued = null;
        if (tip != null) tip.run();
        if (draw != null) draw.run();
    }

    /**
     * Clic pendant que le menu des comptes est ouvert : `true` s'il le prend (dedans) ; dehors, il
     * se ferme et laisse passer le clic.
     */
    public static boolean accountsClick(double x, double y) {
        if (!accountsOpen) return false;
        if (ACCOUNT_HITS.click(x, y)) return true;
        if (x >= menuX0 && x < menuX1 && y >= menuY0 && y < menuY1) return true;
        closeAccounts();
        return false;
    }

    private static Runnable click(Runnable action) {
        return () -> {
            Minecraft.getInstance().getSoundManager().play(UiSound.click());
            action.run();
        };
    }

    private static void tip(Ui ui, String text, int x, int y) {
        int w = ui.c.width(text) + 10;
        ui.ring(x, y, w, 15, Ui.INK);
        ui.inside(x, y, w, 15, Ui.BARK);
        ui.c.text(text, x + 5, y + 4, Ui.PAPER, false);
    }

    /** Clic gauche (`button` 0) ou droit (1) ; un clic droit ferme le menu surgissant ouvert. */
    public boolean click(double x, double y, int button) {
        clickX = (int) x;
        clickY = (int) y;
        if (button == 1 && (dialog == Dialog.MENU || dialog == Dialog.STATUS)) {
            dialog = null;
            return true;
        }
        return (button == 0 || button == 1) && hits.click(x, y, button == 1);
    }

    /** Molette : un élément par cran, dans la fenêtre d'invitation si elle est ouverte. */
    public boolean scroll(double amount) {
        if (amount == 0) return true;
        int step = amount > 0 ? 1 : -1;
        if (dialog == Dialog.INVITE) inviteScroll -= step;
        else if (dialog == Dialog.GROUP) groupScroll -= step;
        else if (dialog == Dialog.PICTURE) showPicture(picture - step);
        else if (dialog == null && chatting()) chatScroll += step;
        else if (dialog == null) scroll -= step;
        return true;
    }

    /** Une saisie de texte est ouverte (chat, recherche d'amis ou d'invitation, pseudo à ajouter, nom de groupe). */
    public boolean typing() {
        return dialog == null && (chatting() || tab == Tab.FRIENDS) || dialog == Dialog.INVITE || dialog == Dialog.ADD || dialog == Dialog.GROUP;
    }

    private boolean chatting() {
        return chatWith != null || chatGroup != null;
    }

    /** Caractères tapés : le message du chat, une recherche, le pseudo à ajouter ou le nom du groupe. */
    public boolean type(String typed) {
        if (dialog == Dialog.GROUP) {
            for (char ch : typed.toCharArray()) {
                if (ch >= ' ' && ch != '§' && ch != 127 && groupName.length() < GROUP_NAME_MAX) groupName += ch;
            }
            groupError = null;
            return true;
        }
        if (dialog == null && chatting()) {
            for (char ch : typed.toCharArray()) {
                if (ch >= ' ' && ch != '§' && ch != 127 && draft.length() < Chat.BODY_MAX) draft += ch;
            }
            return true;
        }
        if (dialog == Dialog.ADD) {
            for (char ch : typed.toCharArray()) {
                if ((ch < 128 && Character.isLetterOrDigit(ch) || ch == '_') && addName.length() < 16) addName += ch;
            }
            addResult = null;
            return true;
        }
        if (dialog == null && tab == Tab.FRIENDS) {
            for (char ch : typed.toCharArray()) {
                if (ch >= ' ' && ch != '§' && ch != 127 && search.length() < QUERY_MAX) search += ch;
            }
            scroll = 0;
            return true;
        }
        if (dialog != Dialog.INVITE) return false;
        for (char ch : typed.toCharArray()) {
            if (ch >= ' ' && ch != '§' && ch != 127 && query.length() < QUERY_MAX) query += ch;
        }
        inviteScroll = 0;
        return true;
    }

    /** Effacement et Entrée dans le chat et la recherche, flèches entre les captures ; `false` si la touche ne sert pas. */
    public boolean key(int key) {
        if (dialog == Dialog.GROUP) {
            if (key == KEY_BACKSPACE && !groupName.isEmpty()) groupName = groupName.substring(0, groupName.length() - 1);
            else if (key == KEY_ENTER || key == KEY_KP_ENTER) createGroup();
            else return false;
            return true;
        }
        if (dialog == null && chatting()) {
            if (key == KEY_BACKSPACE) {
                // Un émoji tient sur deux `char` : on l'efface en entier.
                int cut = draft.length() >= 2 && Character.isLowSurrogate(draft.charAt(draft.length() - 1)) ? 2 : 1;
                if (!draft.isEmpty()) draft = draft.substring(0, draft.length() - cut);
                return true;
            }
            if (key == KEY_ENTER || key == KEY_KP_ENTER) {
                sendDraft();
                return true;
            }
        }
        if (dialog == Dialog.INVITE && key == KEY_BACKSPACE) {
            if (!query.isEmpty()) query = query.substring(0, query.length() - 1);
            return true;
        }
        if (dialog == Dialog.ADD) {
            if (key == KEY_BACKSPACE && !addName.isEmpty()) addName = addName.substring(0, addName.length() - 1);
            else if (key == KEY_ENTER || key == KEY_KP_ENTER) sendRequest();
            else return false;
            return true;
        }
        if (dialog == null && !chatting() && tab == Tab.FRIENDS && key == KEY_BACKSPACE) {
            if (!search.isEmpty()) search = search.substring(0, search.length() - 1);
            scroll = 0;
            return true;
        }
        if (dialog == Dialog.PICTURE && (key == KEY_LEFT || key == KEY_RIGHT)) {
            showPicture(picture + (key == KEY_LEFT ? -1 : 1));
            return true;
        }
        return false;
    }

    /** Échap : ferme la fenêtre ouverte, sinon le menu. */
    public void close() {
        if (Terms.accepted() != Boolean.TRUE) show.accept(parent);
        else if (dialog == Dialog.CONFIRM) dialog = confirm.back;
        else if (dialog != null) dialog = null;
        else if (chatting()) closeChat();
        else if (tab == Tab.FRIENDS && !search.isEmpty()) search = "";
        else show.accept(parent);
    }

    private void sound() {
        minecraft.getSoundManager().play(UiSound.click());
    }

    /** Action d'un bouton, avec le son des boutons du jeu. */
    private Runnable act(Runnable action) {
        return () -> {
            sound();
            action.run();
        };
    }

    private void select(Tab item) {
        tab = item;
        scroll = 0;
        search = "";
        if (item == Tab.CAPTURES) loadCaptures();
        if (item == Tab.WARDROBE && !Wardrobe.loaded()) Wardrobe.refresh();
    }

    public void render(Canvas canvas, int width, int height, int mouseX, int mouseY) {
        Ui top = hits.frame(canvas, mouseX, mouseY);
        // Sous une fenêtre (dont celle des conditions, tant qu'elles ne sont pas acceptées), le menu
        // se dessine sans survol ni clic.
        boolean gate = Terms.accepted() != Boolean.TRUE;
        Ui ui = dialog == null && !gate ? top : new Ui.Hits().frame(canvas, -1, -1);
        canvas.fill(0, 0, width, height, Ui.NIGHT);
        int w = Math.min(width - 2 * M, 420), x = (width - w) / 2, h = height - 2 * M;
        ui.panel(x, M, w, h, Ui.HUMUS);
        if (Accounts.changing()) {
            empty(ui, x, M, w, h, "clover", true, "Mise à jour du compte…", Ui.PAPER, null);
            return;
        }
        if (tab == Tab.FRIENDS) friends(ui, x, M, w, h);
        else if (tab == Tab.HOST) host(ui, x, M, w, h);
        else if (tab == Tab.CAPTURES) captures(ui, x, M, w, h);
        else wardrobe(ui, x, M, w, h);
        if (gate || dialog != null) canvas.above(() -> {
            boolean popover = !gate && (dialog == Dialog.MENU || dialog == Dialog.STATUS);
            if (!popover) canvas.fill(0, 0, width, height, 0x99000000);
            if (gate) terms(top, width, height);
            else if (dialog == Dialog.MENU) popover(top, width, height, menuGroup != null ? groupMenu() : friendMenu());
            else if (dialog == Dialog.STATUS) popover(top, width, height, statusMenu());
            else if (dialog == Dialog.ADD) addFriend(top, width, height);
            else if (dialog == Dialog.GROUP) newGroup(top, width, height);
            else if (dialog == Dialog.CONFIRM) confirm(top, width, height);
            else if (dialog == Dialog.SETTINGS) settings(top, width, height);
            else if (dialog == Dialog.INVITE) invite(top, width, height);
            else if (dialog == Dialog.RULES) rules(top, width, height);
            else picture(top, width, height);
        });
        top.tooltip(width, height);
    }

    /** En-tête du contenu : icône, titre, statut à droite ; renvoie le haut du corps. */
    private int header(Ui ui, int x, int y, int w, String icon, int iconColor, String title, String status, int statusColor) {
        ui.icon(icon, x + 10, y + 10, iconColor, 1);
        ui.c.text("§l" + title, x + 23, y + 10, Ui.PAPER, true);
        if (status != null) {
            int sw = ui.c.width(status);
            ui.c.text(status, x + w - 10 - sw, y + 10, statusColor, false);
            if (statusColor == Ui.LEAF_HI) ui.c.fill(x + w - 17 - sw, y + 11, x + w - 13 - sw, y + 15, Ui.LEAF);
        }
        ui.hline(x + 2, x + w - 2, y + 26, Ui.ROOT);
        return y + 34;
    }

    /** Pied : séparateur et « Retour » à droite ; renvoie le haut des boutons. */
    private int footer(Ui ui, int x, int y, int w, int h) {
        int top = y + h - 24;
        ui.hline(x + 2, x + w - 2, top - 5, Ui.ROOT);
        ui.button(x + w - 8 - ui.buttonWidth("Retour", null), top, "Retour", null, act(this::close));
        return top;
    }

    private void message(Ui ui, int x, int y, int w, String line, String detail) {
        ui.c.text(ui.fit(line, w - 20), x + 10, y, Ui.PAPER, false);
        if (detail != null) ui.c.text(ui.fit(detail, w - 20), x + 10, y + 12, Ui.LICHEN, false);
    }

    /** État vide, chargement (icône qui respire) ou erreur, centré dans `x, y, w, h`. */
    private void empty(Ui ui, int x, int y, int w, int h, String icon, boolean loading, String title, int titleColor, String detail) {
        int cx = x + w / 2, cy = y + Math.max(0, (h - 32 - 9 - (detail == null ? 0 : 12)) / 2);
        ui.icon(icon, cx - 12, cy, Ui.alpha(Ui.LICHEN, loading ? Ui.pulse() : 0x73), 3);
        String t = ui.fit(title, w - 20);
        ui.c.text(t, cx - ui.c.width(t) / 2, cy + 32, titleColor, false);
        if (detail == null) return;
        String d = ui.fit(detail, w - 20);
        ui.c.text(d, cx - ui.c.width(d) / 2, cy + 44, Ui.LICHEN, false);
    }

    /** Fenêtre centrée : fond, icône et titre ; renvoie `{x, y}`. */
    private int[] window(Ui ui, int width, int height, int w, int h, String icon, int iconColor, String title) {
        int x = (width - w) / 2, y = (height - h) / 2;
        ui.panel(x, y, w, h, Ui.BARK);
        ui.icon(icon, x + 12, y + 12, iconColor, 1);
        ui.c.text(ui.fit("§l" + title, w - 40), x + 25, y + 12, Ui.PAPER, true);
        return new int[] {x, y};
    }

    // Amis

    private void friends(Ui ui, int x, int y, int w, int h) {
        if (chatting()) {
            chat(ui, x, y, w, h);
            return;
        }
        // Relue toutes les 15 s tant que la page est ouverte : demandes, statuts et serveurs des amis.
        if (Friends.loaded() && Friends.stale(15_000)) Friends.refresh(() -> {});
        int top = header(ui, x, y, w, "friends", Ui.LEAF_HI, "Amis", null, 0);
        statusButton(ui, x + w - 8, y + 5);
        int bottom = footer(ui, x, y, w, h);
        int refresh = ui.buttonWidth("Actualiser", "refresh");
        ui.button(x + 8, bottom, "Actualiser", "refresh", Friends.loading() ? null : act(() -> Friends.refresh(() -> {})));
        boolean failed = notice != null && System.currentTimeMillis() - noticeAt < 6_000;
        String hint = failed ? notice : "Clic droit : plus d'actions";
        int hintRoom = w - 16 - refresh - ui.buttonWidth("Retour", null) - 20;
        if (hintRoom > 60) ui.c.text(ui.fit(hint, hintRoom), x + 18 + refresh, bottom + 4, failed ? Ui.BERRY : Ui.alpha(Ui.LICHEN, 0x99), false);
        int listBottom = bottom - 8, room = listBottom - top;
        if (!Friends.loaded()) {
            empty(ui, x, top, w, room, "friends", true, "Chargement de tes amis…", Ui.PAPER, null);
            return;
        }
        if (Friends.friendsError() != null) {
            empty(ui, x, top, w, room, "x", false, "Amis indisponibles", Ui.BERRY, Friends.friendsError());
            return;
        }
        int add = ui.buttonWidth("Ajouter", "plus"), make = ui.buttonWidth("Groupe", "plus");
        ui.field(x + 8, top - 2, w - 16 - add - 6 - make - 4, search, "Rechercher un ami…", "search");
        if (ui.button(x + w - 8 - add - 4 - make, top - 1, "Groupe", "plus", act(this::openNewGroup))) ui.tip("Créer un groupe d'amis");
        ui.button(x + w - 8 - add, top - 1, "Ajouter", "plus", act(this::openAdd));
        top += 22;
        room = listBottom - top;
        // Demandes reçues, les amis joignables, les groupes, puis les autres amis dans l'ordre du
        // launcher (en ligne, hors ligne), puis les demandes envoyées.
        String q = search.toLowerCase(Locale.ROOT);
        List<Object> incoming = new ArrayList<>(), outgoing = new ArrayList<>(), joinable = new ArrayList<>(), online = new ArrayList<>(), offline = new ArrayList<>(), groups = new ArrayList<>();
        for (Friends.Group group : Friends.groups()) {
            boolean match = group.name.toLowerCase(Locale.ROOT).contains(q);
            for (String member : group.members) match |= member.toLowerCase(Locale.ROOT).contains(q);
            if (match) groups.add(group);
        }
        for (Friends.Request request : Friends.requests()) {
            if (request.name.toLowerCase(Locale.ROOT).contains(q)) (request.incoming ? incoming : outgoing).add(request);
        }
        for (Friends.Friend friend : Friends.friends()) {
            if (friend.name.toLowerCase(Locale.ROOT).contains(q)) (friend.joinable() ? joinable : friend.status != null ? online : offline).add(friend);
        }
        List<Object> items = new ArrayList<>();
        section(items, "Demandes reçues", incoming);
        section(items, "Joignables maintenant", joinable);
        section(items, "Groupes", groups);
        section(items, "En ligne", online);
        section(items, "Hors ligne", offline);
        section(items, "Demandes envoyées", outgoing);
        if (items.isEmpty()) {
            boolean none = q.isEmpty();
            empty(ui, x, top, w, room, none ? "friends" : "search", false, none ? "Pas encore d'amis Clover" : "Personne ne correspond à « " + search + " »", Ui.PAPER, none ? "Ajoute un ami avec son pseudo." : null);
            return;
        }
        boolean highlight = !incoming.isEmpty() || !joinable.isEmpty();
        scroll = list(ui, items, scroll, x + 6, top, w - 16, listBottom, ROW, highlight, (item, ry) -> {
            if (item instanceof Friends.Request) requestRow(ui, (Friends.Request) item, x + 6, ry, w - 16);
            else if (item instanceof Friends.Group) groupRow(ui, (Friends.Group) item, x + 6, ry, w - 16);
            else row(ui, (Friends.Friend) item, x + 6, ry, w - 16);
        });
        ui.scrollbar(x + w - 7, top, room, scroll, shown, items.size());
    }

    /** Section « Titre · nombre » suivie de ses lignes, si elle en a. */
    private static void section(List<Object> items, String title, List<Object> rows) {
        if (rows.isEmpty()) return;
        items.add(title + " · " + rows.size());
        items.addAll(rows);
    }

    private interface Row {
        void draw(Object item, int y);
    }

    /** Éléments affichés par le dernier appel de `list`, pour la barre de défilement. */
    private int shown;

    /**
     * Liste à sections (`String`) et lignes, à partir de `first` (ramené dans les bornes, renvoyé),
     * jusqu'à `bottom` ; la première section en vert si `highlight`.
     */
    private int list(Ui ui, List<Object> items, int first, int x, int top, int w, int bottom, int rowHeight, boolean highlight, Row row) {
        int fit = items.size(), used = 0;
        for (int i = items.size() - 1; i >= 0; i--) {
            used += items.get(i) instanceof String ? SECTION : rowHeight;
            if (used > bottom - top) break;
            fit = i;
        }
        first = Math.max(0, Math.min(first, fit));
        int iy = top;
        shown = 0;
        for (int i = first; i < items.size(); i++, shown++) {
            Object item = items.get(i);
            int ih = item instanceof String ? SECTION : rowHeight;
            // Un titre de section sans place pour sa première ligne attend le défilement.
            if (iy + ih > bottom || item instanceof String && iy + ih + rowHeight > bottom) break;
            if (item instanceof String) ui.section((String) item, x + 4, iy + 2, w - 10, i == 0 && highlight ? Ui.LEAF_HI : Ui.LICHEN);
            else row.draw(item, iy);
            iy += ih;
        }
        return first;
    }

    private void row(Ui ui, Friends.Friend friend, int x, int y, int w) {
        int h = ROW - 2;
        boolean hover = ui.over(x, y, w, h), offline = friend.status == null;
        if (friend.joinable()) {
            ui.c.fill(x, y, x + w, y + h, hover ? 0x2052A96C : 0x1452A96C);
            ui.c.fill(x, y, x + 2, y + h, Ui.LEAF);
        } else if (hover) {
            ui.c.fill(x, y, x + w, y + h, 0x0CF1ECE2);
        }
        ui.head(friend.name, x + 8, y + 4, 2, dot(friend.status));
        if (offline) ui.c.fill(x + 7, y + 3, x + 25, y + 21, 0x8014120F);
        int join = friend.joinable() ? ui.buttonWidth("Rejoindre", "play") + 6 : 0;
        String unread = friend.unread > 99 ? "99+" : friend.unread > 0 ? String.valueOf(friend.unread) : null;
        int pill = unread == null ? 0 : ui.c.width(unread) + 6;
        if (unread != null) {
            // Notifications coupées : pastille grise.
            int px = x + w - join - pill - 6;
            ui.c.fill(px, y + 7, px + pill, y + 18, friend.muted ? Ui.ROOT : Ui.BERRY);
            ui.c.text(unread, px + 3, y + 9, friend.muted ? Ui.LICHEN : Ui.PAPER, false);
        }
        int tx = x + 32, room = w - 32 - join - (pill > 0 ? pill + 6 : 0) - 6;
        ui.c.text(ui.fit("§l" + friend.name, room), tx, y + 4, offline ? Ui.LICHEN : Ui.PAPER, false);
        ui.c.text(ui.fit(activity(friend), room), tx, y + 14, activityColor(friend), false);
        if (friend.joinable()) {
            boolean inGame = minecraft.level != null;
            boolean over = ui.button(x + w - join, y + 4, "Rejoindre", "play", inGame ? null : act(() -> join(friend)));
            if (over && inGame) ui.tip("Quitte ta partie pour rejoindre " + friend.name);
        } else if (friend.server != null && hover) {
            ui.tip("Lance la " + friend.minecraft + " pour le rejoindre");
        }
        // Après le bouton : un clic dessus le garde, ailleurs sur la ligne il ouvre le chat.
        ui.area(x, y, w, h, act(() -> openChat(friend)));
        ui.context(x, y, w, h, () -> openFriendMenu(friend));
    }

    /** Demande reçue (Accepter, Refuser) ou envoyée (Annuler). */
    private void requestRow(Ui ui, Friends.Request request, int x, int y, int w) {
        int h = ROW - 2;
        if (ui.over(x, y, w, h)) ui.c.fill(x, y, x + w, y + h, 0x0CF1ECE2);
        ui.head(request.name, x + 8, y + 4, 2, 0);
        boolean busy = pending.contains(request.uuid);
        int right = x + w - 4, buttons;
        if (request.incoming) {
            int no = ui.buttonWidth("", "x"), yes = ui.buttonWidth("Accepter", "check");
            if (ui.button(right - no, y + 4, "", "x", busy ? null : act(() -> answer(request, "decline")))) ui.tip("Refuser");
            ui.button(right - no - 4 - yes, y + 4, "Accepter", "check", busy ? null : act(() -> answer(request, "accept")));
            buttons = no + 4 + yes;
        } else {
            buttons = ui.buttonWidth("Annuler", null);
            ui.button(right - buttons, y + 4, "Annuler", null, busy ? null : act(() -> answer(request, "cancel")));
        }
        int room = w - 32 - buttons - 10;
        ui.c.text(ui.fit("§l" + request.name, room), x + 32, y + 4, Ui.PAPER, false);
        ui.c.text(ui.fit(request.incoming ? "Veut devenir ton ami" : "Demande envoyée", room), x + 32, y + 14, Ui.alpha(Ui.LICHEN, 0xB0), false);
    }

    /** Groupe : têtes de trois membres en grappe, nom, dernier message, non lus ; clic : son chat. */
    private void groupRow(Ui ui, Friends.Group group, int x, int y, int w) {
        int h = ROW - 2;
        boolean hover = ui.over(x, y, w, h);
        if (hover) ui.c.fill(x, y, x + w, y + h, 0x0CF1ECE2);
        List<String> faces = others(group);
        int[][] at = {{6, 2}, {16, 2}, {11, 12}};
        for (int i = Math.min(faces.size(), 3) - 1; i >= 0; i--) ui.head(faces.get(i), x + at[i][0], y + at[i][1], 1, 0);
        String unread = group.unread > 99 ? "99+" : group.unread > 0 ? String.valueOf(group.unread) : null;
        int pill = unread == null ? 0 : ui.c.width(unread) + 6;
        if (unread != null) {
            int px = x + w - pill - 6;
            ui.c.fill(px, y + 7, px + pill, y + 18, group.muted ? Ui.ROOT : Ui.BERRY);
            ui.c.text(unread, px + 3, y + 9, group.muted ? Ui.LICHEN : Ui.PAPER, false);
        }
        int room = w - 32 - (pill > 0 ? pill + 6 : 0) - 6;
        ui.c.text(ui.fit("§l" + group.name, room), x + 32, y + 4, Ui.PAPER, false);
        String line = group.preview != null ? group.preview : group.members.size() + " membres";
        ui.c.text(ui.fit(line, room), x + 32, y + 14, Ui.alpha(Ui.LICHEN, 0xB0), false);
        ui.area(x, y, w, h, act(() -> openGroupChat(group)));
        ui.context(x, y, w, h, () -> {
            menuFor = null;
            menuGroup = group;
            popX = clickX;
            popY = clickY;
            dialog = Dialog.MENU;
        });
    }

    /** Membres du groupe sans soi, par ordre d'arrivée. */
    private static List<String> others(Friends.Group group) {
        List<String> others = new ArrayList<>();
        for (String member : group.members) if (!member.equalsIgnoreCase(player())) others.add(member);
        return others;
    }

    /** Menu du clic droit sur un groupe : l'ouvrir, ses notifications, le quitter. */
    private List<Item> groupMenu() {
        Friends.Group group = menuGroup;
        List<Item> items = new ArrayList<>();
        items.add(new Item("Écrire", 0, false, false, null, () -> openGroupChat(group)));
        JsonObject mute = new JsonObject();
        mute.addProperty("muted", !group.muted);
        items.add(new Item(group.muted ? "Rétablir les notifications" : "Couper les notifications", 0, false, false, null,
                () -> Friends.act("POST", "/api/launcher/groups/" + group.id + "/state", mute, this::failed)));
        // Le propriétaire qui part passe la main au plus ancien membre ; le dernier supprime le groupe.
        String line = group.members.size() <= 1 ? "Le groupe sera supprimé." : group.owned ? (others(group).isEmpty() ? "Le plus ancien membre" : others(group).get(0)) + " en deviendra propriétaire." : "Tu ne verras plus ses messages.";
        items.add(new Item("Quitter le groupe", 0, true, false, null, () -> ask(new Confirm("Quitter « " + group.name + " » ?",
                line, "Pour revenir, il faudra que son propriétaire t'y ajoute.", "Quitter", () -> leave(group), null))));
        return items;
    }

    private void leave(Friends.Group group) {
        if (chatGroup != null && chatGroup.id == group.id) closeChat();
        Friends.act("DELETE", "/api/launcher/groups/" + group.id + "/members/" + Friends.myId(), null, this::failed);
    }

    /** Accepter, refuser ou annuler une demande d'ami. */
    private void answer(Friends.Request request, String action) {
        JsonObject body = new JsonObject();
        body.addProperty("action", action);
        pending.add(request.uuid);
        Friends.act("POST", "/api/launcher/friends/requests/" + request.uuid, body, error -> {
            pending.remove(request.uuid);
            failed(error);
        });
    }

    /** Échec d'une action, affiché en bas de la page Amis ; rien si elle a réussi. */
    private void failed(String error) {
        if (error == null) return;
        notice = error;
        noticeAt = System.currentTimeMillis();
    }

    /** Bouton du statut choisi, à droite de l'en-tête (`right` : son bord droit) ; absent si le site ne le donne pas. */
    private void statusButton(Ui ui, int right, int y) {
        String status = Friends.status();
        if (status == null) return;
        String label = STATUS_LABELS[Math.max(0, Arrays.asList(STATUSES).indexOf(status))];
        int bw = ui.c.width(label) + 22, bx = right - bw;
        boolean hover = ui.area(bx, y, bw, 16, act(() -> {
            statusPick = null;
            popX = bx + bw;
            popY = y + 18;
            dialog = Dialog.STATUS;
        }));
        ui.block(bx, y, bw, 16, hover, true);
        statusDot(ui, bx + 6, y + 5, status);
        ui.label(label, bx + 16, y + 4, true);
        long until = Friends.statusUntil();
        if (hover) ui.tip(until > 0 ? label + " " + until(until) + " · changer de statut" : "Changer de statut");
    }

    private static void statusDot(Ui ui, int x, int y, String status) {
        ui.c.fill(x, y, x + 6, y + 6, Ui.INK);
        ui.c.fill(x + 1, y + 1, x + 5, y + 5, "invisible".equals(status) ? Ui.LICHEN : dot(status));
    }

    /** « jusqu'à 18:30 », ou « jusqu'au 14/12 à 18:30 » un autre jour. */
    private static String until(long millis) {
        Date at = new Date(millis);
        String day = new SimpleDateFormat("dd/MM", Locale.FRANCE).format(at), hour = new SimpleDateFormat("HH:mm", Locale.FRANCE).format(at);
        return day.equals(new SimpleDateFormat("dd/MM", Locale.FRANCE).format(new Date())) ? "jusqu'à " + hour : "jusqu'au " + day + " à " + hour;
    }

    /** Statuts, puis, pour Occupé, Absent ou Invisible, la durée. */
    private List<Item> statusMenu() {
        List<Item> items = new ArrayList<>();
        String current = Friends.status();
        if (statusPick == null) {
            for (int i = 0; i < STATUSES.length; i++) {
                String status = STATUSES[i];
                Runnable pick = i == 0 ? () -> Friends.setStatus("online", 0, this::failed) : () -> {
                    statusPick = status;
                    dialog = Dialog.STATUS;
                };
                items.add(new Item(STATUS_LABELS[i], "invisible".equals(status) ? Ui.LICHEN : dot(status), false, status.equals(current), STATUS_HINTS[i], pick));
            }
            return items;
        }
        String label = STATUS_LABELS[Arrays.asList(STATUSES).indexOf(statusPick)];
        items.add(new Item(label + " :", 0, false, false, null, null));
        String chosen = statusPick;
        for (int i = 0; i < DURATIONS.length; i++) {
            long duration = DURATIONS[i];
            items.add(new Item(DURATION_LABELS[i], 0, false, false, null, () -> Friends.setStatus(chosen, duration == 0 ? 0 : System.currentTimeMillis() + duration, this::failed)));
        }
        return items;
    }

    private void openFriendMenu(Friends.Friend friend) {
        menuFor = friend;
        menuGroup = null;
        popX = clickX;
        popY = clickY;
        dialog = Dialog.MENU;
    }

    /** Menu du clic droit sur un ami : écrire, rejoindre, notifications, retirer, bloquer. */
    private List<Item> friendMenu() {
        Friends.Friend friend = menuFor;
        List<Item> items = new ArrayList<>();
        items.add(new Item("Écrire", 0, false, false, null, () -> openChat(friend)));
        if (friend.joinable()) {
            boolean inGame = minecraft.level != null;
            items.add(new Item("Rejoindre", 0, false, false, inGame ? "Quitte d'abord ta partie" : null, inGame ? null : () -> join(friend)));
        }
        JsonObject mute = new JsonObject();
        mute.addProperty("muted", !friend.muted);
        items.add(new Item(friend.muted ? "Rétablir les notifications" : "Couper les notifications", 0, false, false, null,
                () -> Friends.act("POST", "/api/launcher/messages/" + friend.uuid + "/state", mute, this::failed)));
        items.add(new Item("Retirer des amis", 0, true, false, null, () -> ask(new Confirm("Retirer " + friend.name + " de tes amis ?",
                "Votre conversation reste lisible.", "Il faudra une nouvelle demande d'ami.", "Retirer",
                () -> Friends.act("DELETE", "/api/launcher/friends/" + friend.uuid, null, this::failed), null))));
        items.add(new Item("Bloquer", 0, true, false, null, () -> ask(new Confirm("Bloquer " + friend.name + " ?",
                "Ni amitié, ni messages, ni demandes.", "Comme /ignore en jeu.", "Bloquer",
                () -> Friends.act("POST", "/api/launcher/blocks/" + friend.uuid, null, this::failed), null))));
        return items;
    }

    /**
     * Menu surgissant près de `popX, popY` (son bord droit s'il déborde), dans l'écran ; un clic
     * ailleurs le ferme. Les actions rouges sous un filet.
     */
    private void popover(Ui ui, int width, int height, List<Item> items) {
        int w = 0, h = 6;
        for (Item item : items) {
            w = Math.max(w, Math.max(ui.c.width(item.label), item.hint == null ? 0 : ui.c.width(item.hint)));
            h += rowHeight(item);
        }
        w += 34;
        int x = popX + w > width - 4 ? popX - w : popX, y = popY + h > height - 4 ? popY - h : popY;
        x = Math.max(4, Math.min(x, width - w - 4));
        y = Math.max(4, Math.min(y, height - h - 4));
        ui.panel(x, y, w, h, Ui.BARK);
        boolean danger = false;
        int iy = y + 3;
        for (Item item : items) {
            int ih = rowHeight(item);
            if (item.danger && !danger) ui.hline(x + 4, x + w - 4, iy, Ui.ROOT);
            danger = item.danger;
            boolean hover = item.run != null && ui.area(x + 2, iy, w - 4, ih, act(() -> {
                dialog = null;
                item.run.run();
            }));
            if (hover) ui.c.fill(x + 2, iy, x + w - 2, iy + ih, 0x1CF1ECE2);
            if (item.dot != 0) {
                ui.c.fill(x + 8, iy + 5, x + 14, iy + 11, Ui.INK);
                ui.c.fill(x + 9, iy + 6, x + 13, iy + 10, item.dot);
            }
            int color = item.run == null ? Ui.LICHEN : item.danger ? Ui.BERRY : Ui.PAPER;
            ui.c.text(item.label, x + (item.dot != 0 ? 19 : 9), iy + 4, color, false);
            if (item.hint != null) ui.c.text(item.hint, x + (item.dot != 0 ? 19 : 9), iy + 14, Ui.alpha(Ui.LICHEN, 0xB0), false);
            if (item.checked) ui.icon("check", x + w - 15, iy + 4, Ui.LEAF_HI, 1);
            iy += ih;
        }
        ui.area(0, 0, width, height, () -> dialog = null);
    }

    private static int rowHeight(Item item) {
        return item.hint == null ? POP_ROW : POP_ROW + 9;
    }

    private void openAdd() {
        addName = "";
        addResult = null;
        dialog = Dialog.ADD;
    }

    /** Fenêtre « Ajouter un ami » : un pseudo, puis la réponse du site sous le champ. */
    private void addFriend(Ui ui, int width, int height) {
        int w = Math.min(width - 20, 260), h = 104;
        int[] at = window(ui, width, height, w, h, "plus", Ui.LEAF_HI, "Ajouter un ami");
        int x = at[0], y = at[1];
        ui.c.text(ui.fit("Pseudo d'un joueur venu sur Clover.", w - 24), x + 12, y + 28, Ui.LICHEN, false);
        ui.field(x + 12, y + 40, w - 24, addName, "Pseudo Minecraft", null);
        if (addResult != null) ui.c.text(ui.fit(addResult, w - 24), x + 12, y + 63, addError ? Ui.BERRY : Ui.LEAF_HI, false);
        int send = ui.buttonWidth(adding ? "Envoi…" : "Envoyer", adding ? null : "plus");
        boolean ready = !adding && addName.matches(PLAYER_NAME);
        ui.button(x + w - 12 - send, y + h - 24, adding ? "Envoi…" : "Envoyer", adding ? null : "plus", ready ? act(this::sendRequest) : null);
        ui.button(x + w - 12 - send - 8 - ui.buttonWidth("Fermer", null), y + h - 24, "Fermer", null, act(() -> dialog = null));
    }

    private void sendRequest() {
        String name = addName.trim();
        if (adding || !name.matches(PLAYER_NAME)) return;
        adding = true;
        JsonObject body = new JsonObject();
        body.addProperty("name", name);
        Friends.act("POST", "/api/launcher/friends/requests", body, error -> {
            adding = false;
            addError = error != null;
            if (error != null) {
                addResult = error;
                return;
            }
            addName = "";
            // Il m'avait déjà demandé : nous voilà amis.
            boolean friends = false;
            for (Friends.Friend friend : Friends.friends()) friends |= friend.name.equalsIgnoreCase(name);
            addResult = friends ? "Vous êtes maintenant amis, " + name + " et toi." : "Demande envoyée à " + name + ".";
        });
    }

    private void openNewGroup() {
        groupName = "";
        groupPicks.clear();
        groupScroll = 0;
        groupError = null;
        dialog = Dialog.GROUP;
    }

    /** Fenêtre « Nouveau groupe » : son nom, puis 2 à 9 amis à cocher. */
    private void newGroup(Ui ui, int width, int height) {
        int w = Math.min(width - 20, 300), h = Math.min(height - 20, 240);
        int[] at = window(ui, width, height, w, h, "friends", Ui.LEAF_HI, "Nouveau groupe");
        int x = at[0], y = at[1];
        ui.field(x + 12, y + 30, w - 24, groupName, "Nom du groupe", null);
        int picked = groupPicks.size();
        ui.section("Amis · " + picked + "/" + GROUP_MAX, x + 12, y + 54, w - 24, picked > GROUP_MAX ? Ui.BERRY : Ui.LICHEN);
        int top = y + 66, bottom = y + h - 32;
        ui.hline(x + 2, x + w - 2, bottom + 2, Ui.ROOT);
        String label = creating ? "Création…" : "Créer";
        int go = ui.buttonWidth(label, creating ? null : "check");
        boolean ready = !creating && !groupName.trim().isEmpty() && picked >= GROUP_MIN && picked <= GROUP_MAX;
        ui.button(x + w - 12 - go, y + h - 24, label, creating ? null : "check", ready ? act(this::createGroup) : null);
        int close = ui.buttonWidth("Fermer", null);
        ui.button(x + w - 12 - go - 8 - close, y + h - 24, "Fermer", null, act(() -> dialog = null));
        String note = groupError != null ? groupError : picked < GROUP_MIN ? "Coche au moins " + GROUP_MIN + " amis." : null;
        if (note != null) ui.c.text(ui.fit(note, w - 24 - go - close - 20), x + 12, y + h - 20, groupError != null ? Ui.BERRY : Ui.LICHEN, false);
        List<Object> items = new ArrayList<>(Friends.friends());
        if (items.isEmpty()) {
            empty(ui, x, top, w, bottom - top, "friends", false, "Pas encore d'amis Clover", Ui.PAPER, "Ajoute-les depuis la page Amis.");
            return;
        }
        groupScroll = list(ui, items, groupScroll, x + 8, top, w - 20, bottom - 2, INVITE_ROW, false, (item, ry) -> {
            Friends.Friend friend = (Friends.Friend) item;
            boolean on = groupPicks.contains(friend.uuid);
            int rx = x + 8, rw = w - 20;
            boolean hover = ui.area(rx, ry, rw, INVITE_ROW - 2, act(() -> {
                if (!groupPicks.remove(friend.uuid) && groupPicks.size() < GROUP_MAX) groupPicks.add(friend.uuid);
                groupError = null;
            }));
            if (hover) ui.c.fill(rx, ry, rx + rw, ry + INVITE_ROW - 2, 0x0CF1ECE2);
            ui.head(friend.name, rx + 4, ry + 2, 2, dot(friend.status));
            ui.c.text(ui.fit(friend.name, rw - 50), rx + 28, ry + 6, Ui.PAPER, false);
            int bx = rx + rw - 16, by = ry + 5;
            ui.c.fill(bx + 1, by + 1, bx + 10, by + 10, 0xFF000000);
            ui.c.fill(bx, by, bx + 9, by + 9, on ? hover ? Ui.LEAF_HI : Ui.LEAF : hover ? 0xFF474747 : 0xFF323232);
            if (on) ui.icon("check", bx + 1, by + 1, Ui.TEXT, 1);
        });
        ui.scrollbar(x + w - 9, top, bottom - 2 - top, groupScroll, shown, items.size());
    }

    /** Crée le groupe puis ouvre son chat ; le refus du site reste dans la fenêtre. */
    private void createGroup() {
        String name = groupName.trim();
        if (creating || name.isEmpty() || groupPicks.size() < GROUP_MIN || groupPicks.size() > GROUP_MAX) return;
        creating = true;
        JsonObject body = new JsonObject();
        body.addProperty("name", name);
        JsonArray members = new JsonArray();
        for (String uuid : groupPicks) members.add(uuid);
        body.add("members", members);
        Friends.act("POST", "/api/launcher/groups", body, error -> {
            creating = false;
            if (error != null) {
                groupError = error;
                return;
            }
            dialog = null;
            // Le plus récent de mes groupes : celui qu'on vient de créer.
            Friends.Group created = null;
            for (Friends.Group group : Friends.groups()) if (group.owned && (created == null || group.id > created.id)) created = group;
            if (created != null) openGroupChat(created);
        });
    }

    // Chat

    private void openChat(Friends.Friend friend) {
        if (rulesFirst(() -> openChat(friend))) return;
        chatWith = friend;
        chatGroup = null;
        draft = "";
        chatScroll = 0;
        Chat.open(friend.uuid);
    }

    private void openGroupChat(Friends.Group group) {
        if (rulesFirst(() -> openGroupChat(group))) return;
        chatWith = null;
        chatGroup = group;
        draft = "";
        chatScroll = 0;
        Chat.openGroup(group.id);
    }

    /** Règles du chat pas encore acceptées : leur fenêtre, puis `then`. */
    private boolean rulesFirst(Runnable then) {
        if (Terms.chatAccepted()) return false;
        afterRules = then;
        rulesOk = false;
        dialog = Dialog.RULES;
        return true;
    }

    /** Retour à la liste, dont les messages non lus sont relus. */
    private void closeChat() {
        chatWith = null;
        chatGroup = null;
        Chat.open(null);
        Friends.refresh(() -> {});
    }

    private void share(Friends.Group group) {
        Meeting point = location.get();
        if (point == null || !Chat.inGroup(group.id) || !Chat.canWrite() || Chat.sending()) return;
        String account = Friends.myId();
        ask(new Confirm("Partager dans " + group.name + " ?", point.coordinates() + " · " + point.dimension,
                "Repère de 10 min. Le message restera dans le groupe.", "Partager", () -> {
            Meeting current = location.get();
            if (chatGroup != group || !Chat.inGroup(group.id) || !account.equals(Friends.myId()) || current == null
                    || !current.dimension.equals(point.dimension) || !Chat.canWrite() || Chat.sending()) return;
            chatScroll = 0;
            Chat.send(point.text(), sent -> {});
        }, null, "play"));
    }

    /** Envoie le brouillon ; il revient dans le champ si l'envoi échoue. */
    private void sendDraft() {
        String text = draft.trim();
        if (text.isEmpty() || Chat.sending() || !Chat.canWrite()) return;
        sound();
        String typed = draft;
        draft = "";
        chatScroll = 0;
        Chat.send(text, sent -> {
            if (!sent) minecraft.execute(() -> {
                if (draft.isEmpty()) draft = typed;
            });
        });
    }

    /**
     * Conversation avec `chatWith` ou `chatGroup` : en-tête à sa tête (ou celles du groupe), messages
     * en bulles (les siens à droite, en vert ; dans un groupe, l'auteur au-dessus des autres),
     * réactions avec un ami (pastilles sous la bulle, barre au survol), saisie en bas.
     */
    private void chat(Ui ui, int x, int y, int w, int h) {
        Chat.poll();
        Friends.Friend friend = chatWith;
        Friends.Group group = chatGroup;
        if (group != null) {
            List<String> faces = others(group);
            for (int i = Math.min(faces.size(), 2) - 1; i >= 0; i--) ui.head(faces.get(i), x + 8 + i * 8, y + 5 + i * 4, 1, 0);
            int space = w - 50;
            if (location != null && location.get() != null && Chat.inGroup(group.id)) {
                int button = ui.buttonWidth("Repère", null);
                space -= button;
                ui.button(x + w - button - 8, y + 5, "Repère", null,
                        Chat.canWrite() && !Chat.sending() ? act(() -> share(group)) : null);
            }
            ui.c.text(ui.fit("§l" + group.name, space), x + 30, y + 5, Ui.PAPER, true);
            String members = group.members.size() == 1 ? "1 membre" : group.members.size() + " membres";
            ui.c.text(ui.fit(members + " · " + (faces.isEmpty() ? "toi" : String.join(", ", faces) + " et toi"), space), x + 30, y + 15, Ui.alpha(Ui.LICHEN, 0xB0), false);
        } else {
            ui.head(friend.name, x + 8, y + 5, 2, dot(friend.status));
            ui.c.text(ui.fit("§l" + friend.name, w - 50), x + 30, y + 5, Ui.PAPER, true);
            ui.c.text(ui.fit(activity(friend), w - 50), x + 30, y + 15, activityColor(friend), false);
        }
        ui.hline(x + 2, x + w - 2, y + 26, Ui.ROOT);
        int top = y + 32;
        int bottom = footer(ui, x, y, w, h);
        boolean writable = Chat.canWrite() || !Chat.loaded();
        int send = ui.buttonWidth("Envoyer", "play"), back = ui.buttonWidth("Retour", null);
        int fieldW = w - 16 - back - 6 - send - 6;
        String to = group != null ? "Écris au groupe…" : "Écris à " + friend.name + "…";
        ui.field(x + 8, bottom - 1, fieldW, draft, writable ? to : "Conversation en lecture seule", null);
        boolean ready = Chat.canWrite() && !Chat.sending() && !draft.trim().isEmpty();
        ui.button(x + 8 + fieldW + 6, bottom, "Envoyer", "play", ready ? act(this::sendDraft) : null);
        int room = bottom - 8 - top;
        List<Chat.Message> messages = Chat.messages();
        if (!Chat.loaded()) {
            empty(ui, x, top, w, room, "friends", true, "Chargement de la conversation…", Ui.PAPER, null);
            return;
        }
        if (messages.isEmpty()) {
            if (Chat.error() != null) empty(ui, x, top, w, room, "x", false, "Conversation indisponible", Ui.BERRY, Chat.error());
            else empty(ui, x, top, w, room, "friends", false, "Aucun message pour l'instant", Ui.PAPER, group != null ? "Dis bonjour au groupe !" : "Dis bonjour à " + friend.name + " !");
            return;
        }
        if (Chat.error() != null) ui.c.text(ui.fit(Chat.error(), w - 20), x + 10, bottom - 18, Ui.BERRY, false);
        chatScroll = Math.max(0, Math.min(chatScroll, messages.size() - 1));
        int max = Math.min(w * 2 / 3, 240), by = bottom - 8 - (Chat.error() != null ? 12 : 0);
        for (int i = messages.size() - 1 - chatScroll; i >= 0; i--) {
            Chat.Message message = messages.get(i);
            List<String> lines = bubbleLines(ui, message, max - 10);
            boolean reacted = message.mine != null || message.theirs != null;
            // Groupe : l'auteur au-dessus du premier de ses messages d'affilée.
            Chat.Message before = i > 0 ? messages.get(i - 1) : null;
            boolean author = message.sender != null && !message.fromMe && (before == null || before.fromMe || !message.sender.equals(before.sender));
            int bw = 10, bh = lines.size() * 10 + 6, label = author ? 10 : 0, mh = label + bh + (reacted ? 8 : 0);
            for (String line : lines) bw = Math.max(bw, ui.c.width(line) + 10);
            if (by - mh < top) break;
            int my = by - mh, bx = message.fromMe ? x + w - 10 - bw : x + 10;
            if (author) ui.c.text(ui.fit(message.sender, max), bx + 1, my, Ui.LICHEN, false);
            bubble(ui, message, lines, bx, my + label, bw, bh, x + 6, w - 12);
            if (group != null && follow != null && !message.fromMe && !message.deleted && !message.gif) {
                Meeting point = Meeting.parse(message.text, message.at, System.currentTimeMillis());
                if (point != null && Chat.inGroup(group.id) && location.get() != null) {
                    ui.button(bx + bw + 5, my + label, "Suivre", null, act(() -> {
                        if (chatGroup == group && Chat.inGroup(group.id) && point.expires > System.currentTimeMillis()
                                && location.get() != null && Chat.messages().stream().anyMatch(m -> m.id == message.id
                                && !m.deleted && m.text.equals(message.text))) {
                            follow.accept(point);
                            closeChat();
                            show.accept(parent);
                        }
                    }));
                }
            }
            by = my - 4;
        }
        ui.scrollbar(x + w - 7, top, room, messages.size() - 1 - chatScroll, 1, messages.size());
    }

    /** Lignes d'une bulle : le texte coupé à `max` px, paragraphe par paragraphe. */
    private static List<String> bubbleLines(Ui ui, Chat.Message message, int max) {
        String text = message.deleted ? "Message supprimé" : message.gif ? "GIF" + (message.text.isEmpty() ? "" : " · " + message.text) : message.text;
        List<String> lines = new ArrayList<>();
        for (String paragraph : text.split("\n", -1)) {
            List<String> wrapped = ui.wrap(paragraph, max);
            if (wrapped.isEmpty()) lines.add("");
            for (String line : wrapped) lines.add(ui.fit(line, max));
        }
        return lines;
    }

    /** Bulle, ses pastilles de réaction, et au survol de sa ligne la barre de réactions et l'heure. */
    private void bubble(Ui ui, Chat.Message message, List<String> lines, int bx, int by, int bw, int bh, int rowX, int rowW) {
        boolean hover = ui.over(rowX, by, rowW, bh), over = ui.over(bx, by, bw, bh);
        int fill = message.fromMe ? (over ? 0xFF38593F : 0xFF2D4A35) : (over ? 0xFF35302A : 0xFF2A2620);
        ui.inside(bx, by, bw, bh, fill);
        int color = message.deleted || message.gif ? Ui.LICHEN : Ui.PAPER;
        for (int i = 0; i < lines.size(); i++) ui.c.text(lines.get(i), bx + 5, by + 4 + i * 10, color, false);
        if (over) ui.tip(ago(message.at).substring(0, 1).toUpperCase(Locale.ROOT) + ago(message.at).substring(1));
        // Pastilles : celle de l'ami, puis la sienne (cliquer la sienne la retire).
        int px = message.fromMe ? bx + bw - 4 - 13 : bx + 4, step = message.fromMe ? -15 : 15;
        if (message.theirs != null) {
            pill(ui, message.theirs, px, by + bh - 3, false);
            px += step;
        }
        if (message.mine != null) {
            String mine = message.mine;
            if (ui.area(px, by + bh - 3, 13, 11, act(() -> Chat.react(message.id, mine)))) ui.tip("Retirer ta réaction");
            pill(ui, mine, px, by + bh - 3, true);
        }
        if (!hover || message.deleted || !Chat.canWrite() || Chat.group()) return;
        int barW = Chat.REACTIONS.length * 11 + 4, barX = message.fromMe ? bx - 6 - barW : bx + bw + 6;
        ui.ring(barX, by, barW, 15, Ui.INK);
        ui.inside(barX, by, barW, 15, Ui.BARK);
        for (int i = 0; i < Chat.REACTIONS.length; i++) {
            String emoji = Chat.REACTIONS[i];
            int ix = barX + 2 + i * 11;
            boolean on = Ui.sameReaction(emoji, message.mine);
            boolean cell = ui.area(ix, by + 2, 11, 11, act(() -> Chat.react(message.id, emoji)));
            if (on || cell) ui.c.fill(ix, by + 2, ix + 11, by + 13, on ? Ui.alpha(Ui.LEAF, 0x80) : 0x20FFFFFF);
            ui.reaction(emoji, ix + 2, by + 4);
        }
    }

    /** Pastille de réaction sous une bulle ; la sienne cerclée de vert. */
    private static void pill(Ui ui, String emoji, int x, int y, boolean mine) {
        ui.ring(x, y, 13, 11, mine ? Ui.LEAF : Ui.INK);
        ui.inside(x, y, 13, 11, Ui.BARK);
        ui.reaction(emoji, x + 3, y + 2);
    }

    private static int dot(String status) {
        if (status == null) return 0;
        return "busy".equals(status) ? Ui.BERRY : "away".equals(status) ? Ui.AMBER : Ui.LEAF;
    }

    /** « Monde · Ma base », « Occupé · Practice », « Vu il y a 2 heures »… comme dans le launcher. */
    private static String activity(Friends.Friend friend) {
        if (friend.joinable()) return (friend.world ? "Monde · " : "Serveur · ") + friend.server;
        if (friend.server != null) return "Héberge « " + friend.server + " » en " + friend.minecraft;
        if (friend.status == null) return friend.lastSeen > 0 ? "Vu " + ago(friend.lastSeen) : "Hors ligne";
        String label = "busy".equals(friend.status) ? "Occupé" : "away".equals(friend.status) ? "Absent" : "En ligne";
        return friend.activity != null ? label + " · " + friend.activity : label;
    }

    private static int activityColor(Friends.Friend friend) {
        if (friend.joinable()) return Ui.LEAF_HI;
        if (friend.server != null || friend.status == null) return Ui.alpha(Ui.LICHEN, 0xB0);
        return "online".equals(friend.status) ? Ui.LEAF_HI : dot(friend.status);
    }

    /** « il y a 5 minutes », « il y a 2 heures », « hier », « il y a 3 jours ». */
    static String ago(long millis) {
        long minutes = Math.max(1, Math.round((System.currentTimeMillis() - millis) / 60000.0));
        if (minutes < 60) return "il y a " + minutes + (minutes > 1 ? " minutes" : " minute");
        if (minutes < 24 * 60) {
            long hours = Math.round(minutes / 60.0);
            return "il y a " + hours + (hours > 1 ? " heures" : " heure");
        }
        long days = Math.round(minutes / 1440.0);
        return days == 1 ? "hier" : "il y a " + days + " jours";
    }

    /** Comme un clic sur l'ami dans la liste Multijoueur, qui devient l'écran de retour. */
    private void join(Friends.Friend friend) {
        JoinMultiplayerScreen screen = new JoinMultiplayerScreen(parent);
        show.accept(screen);
        ((JoinAccessor) screen).cloverclient$join(Compat.serverData(friend.name + " · " + friend.server, friend.address));
    }

    // Héberger

    private void host(Ui ui, int x, int y, int w, int h) {
        IntegratedServer server = minecraft.getSingleplayerServer();
        Friends.Host state = server != null ? Friends.host() : Friends.Host.IDLE;
        String world = Friends.worldName(minecraft);
        String title = server != null ? "Héberger « " + world + " »" : "Héberger";
        String status = state == Friends.Host.OPEN ? "EN LIGNE" : state == Friends.Host.OPENING ? "OUVERTURE…" : null;
        int top = header(ui, x, y, w, "host", Ui.GOLD_TOP, ui.fit(title, w - 110), status, state == Friends.Host.OPEN ? Ui.LEAF_HI : Ui.LICHEN);
        int bottom = footer(ui, x, y, w, h);
        int room = bottom - 8 - top;
        if (server == null) {
            empty(ui, x, top, w, room, "host", false, minecraft.level != null ? "Seul un monde solo s'ouvre à tes amis" : "Ouvre d'abord un monde solo", Ui.PAPER, "Tes amis te rejoindront en un clic, sans code ni port.");
            return;
        }
        if (state == Friends.Host.OPENING) {
            empty(ui, x, top, w, room, "host", true, "Ouverture de « " + world + " »…", Ui.PAPER, "Le launcher prépare l'invitation.");
            return;
        }
        if (state == Friends.Host.OPEN) {
            List<String> guests = guests(server);
            int stop = ui.buttonWidth("Arrêter", "x");
            ui.button(x + 8, bottom, "Arrêter", "x", act(() -> stop(world, guests.size())));
            ui.button(x + 16 + stop, bottom, "Inviter des amis", "plus", act(this::openInvite));
            message(ui, x, top + 2, w, "Tes amis Clover voient « " + world + " » dans leur liste.", "Ils te rejoignent en un clic, sans code.");
            int cy = top + 30;
            ui.section("Code pour les autres joueurs Clover", x + 10, cy, w - 20, Ui.LICHEN);
            boolean copied = System.currentTimeMillis() - copiedAt < 1500;
            String copy = copied ? "Copié" : "Copier";
            int bw = ui.buttonWidth(copy, copied ? "check" : "copy");
            int boxW = Math.min(w - 20, 30 + ui.c.width("§l" + Friends.code()) + bw);
            ui.sunken(x + 10, cy + 12, boxW, 28);
            ui.c.text("§l" + Friends.code(), x + 22, cy + 22, Ui.GOLD_TOP, true);
            ui.button(x + 10 + boxW - bw - 6, cy + 18, copy, copied ? "check" : "copy", act(() -> {
                minecraft.keyboardHandler.setClipboard(Friends.code());
                copiedAt = System.currentTimeMillis();
            }));
            players(ui, guests, x + 10, cy + 50, w - 20, bottom - 8);
            return;
        }
        if (state == Friends.Host.FAILED) message(ui, x, bottom - 30, w, "Pas encore ouvert aux amis.", Friends.hostError());
        // Carte « Ouvrir à tes amis ».
        String go = state == Friends.Host.FAILED ? "Réessayer" : "Héberger";
        int bw = ui.buttonWidth(go, "host");
        ui.panel(x + 8, top, w - 16, 36, Ui.BARK);
        ui.sunken(x + 15, top + 7, 22, 22);
        ui.icon("host", x + 22, top + 14, Ui.GOLD_TOP, 1);
        int text = w - 16 - 44 - bw - 14;
        ui.c.text(ui.fit("§lOuvrir à tes amis", text), x + 44, top + 9, Ui.PAPER, false);
        ui.c.text(ui.fit("Mode de jeu, difficulté, commandes : à toi de choisir.", text), x + 44, top + 20, Ui.LICHEN, false);
        ui.button(x + w - 16 - bw, top + 10, go, "host", act(this::openSettings));
    }

    /** Joueurs du monde, sans soi. */
    private List<String> guests(IntegratedServer server) {
        List<String> guests = new ArrayList<>();
        String self = minecraft.getUser().getName();
        for (String name : server.getPlayerNames()) if (!name.equals(self)) guests.add(name);
        return guests;
    }

    /** Section « Joueurs connectés » : une tête et un pseudo par ligne, jusqu'à `bottom`. */
    private void players(Ui ui, List<String> guests, int x, int y, int w, int bottom) {
        if (y + 22 > bottom) return;
        ui.section("Joueurs connectés · " + guests.size(), x, y, w, Ui.LICHEN);
        y += 13;
        if (guests.isEmpty()) {
            ui.c.text("Personne pour l'instant.", x, y + 1, Ui.alpha(Ui.LICHEN, 0xB0), false);
            return;
        }
        for (int i = 0; i < guests.size(); i++, y += 13) {
            if (y + 26 > bottom && i < guests.size() - 1) {
                ui.c.text("+ " + (guests.size() - i) + " autres", x, y + 1, Ui.LICHEN, false);
                return;
            }
            ui.head(guests.get(i), x + 1, y, 1, Ui.LEAF);
            ui.c.text(ui.fit(guests.get(i), w - 16), x + 14, y, Ui.PAPER, false);
        }
    }

    /** Arrête l'hébergement ; demande d'abord si des joueurs sont dans le monde. */
    private void stop(String world, int guests) {
        if (guests == 0) {
            Friends.stopHosting();
            return;
        }
        String line = guests + (guests > 1 ? " joueurs sont" : " joueur est") + " dans « " + world + " ».";
        ask(new Confirm("Arrêter l'hébergement ?", line, "Ceux venus par Clover seront déconnectés.", "Arrêter", Friends::stopHosting, null));
    }

    private void ask(Confirm question) {
        confirm = question;
        dialog = Dialog.CONFIRM;
    }

    /** Fenêtre de confirmation : Annuler à gauche, action rouge à droite. */
    private void confirm(Ui ui, int width, int height) {
        int textWidth = Math.max(ui.c.width(confirm.title), Math.max(ui.c.width(confirm.line), ui.c.width(confirm.detail)));
        int w = Math.min(width - 20, Math.max(260, textWidth + 26)), h = 82, x = (width - w) / 2, y = (height - h) / 2;
        ui.panel(x, y, w, h, Ui.BARK);
        ui.c.text(ui.fit("§l" + confirm.title, w - 24), x + 12, y + 12, Ui.PAPER, true);
        ui.c.text(ui.fit(confirm.line, w - 24), x + 12, y + 29, Ui.LICHEN, false);
        ui.c.text(ui.fit(confirm.detail, w - 24), x + 12, y + 41, Ui.LICHEN, false);
        Confirm shown = confirm;
        int bw = ui.buttonWidth(shown.action, shown.icon);
        ui.button(x + w - 12 - bw, y + h - 24, shown.action, shown.icon, act(() -> {
            dialog = null;
            shown.run.run();
        }));
        ui.button(x + w - 12 - bw - 8 - ui.buttonWidth("Annuler", null), y + h - 24, "Annuler", null, act(() -> dialog = shown.back));
    }

    /**
     * Fenêtre des conditions, une fois par compte avant tout le menu : âge, CGU et politique de
     * confidentialité du site, à lire dans le navigateur. En-tête, corps en deux sections (les
     * documents, puis l'accord), pied plus sombre avec les boutons.
     */
    private void terms(Ui ui, int width, int height) {
        final int pad = 10, head = 38, foot = 28;
        int w = Math.min(width - 16, 360), text = w - 2 * pad;
        List<String> intro = ui.wrap("Amis, mondes partagés et garde-robe passent par ton compte Clover Games : lis nos conditions avant de continuer.", text);
        List<String> age = ui.wrap("J'ai au moins 13 ans et, si je suis mineur, l'accord d'un parent.", text - 16);
        List<String> read = ui.wrap("J'ai lu et j'accepte les CGU et la politique de confidentialité.", text - 16);
        int body = intro.size() * 11 + 8 + SECTION + 16 + 10 + SECTION + boxHeight(age) + 6 + boxHeight(read);
        int h = head + pad + body + pad + foot;
        int x = (width - w) / 2, y = Math.max(2, (height - h) / 2);
        ui.panel(x, y, w, h, Ui.BARK);

        // En-tête : trèfle dans un carré enfoncé, titre et sous-titre.
        ui.sunken(x + pad, y + pad, 18, 18);
        ui.icon("clover", x + pad + 5, y + pad + 5, Ui.LEAF_HI, 1);
        ui.c.text(ui.fit("§lBienvenue dans le menu Clover", text - 26), x + pad + 26, y + pad, Ui.PAPER, true);
        ui.c.text(ui.fit("Une seule fois par compte", text - 26), x + pad + 26, y + pad + 10, Ui.LICHEN, false);
        ui.hline(x + 2, x + w - 2, y + head, Ui.ROOT);

        int cx = x + pad, cy = y + head + pad;
        for (String line : intro) {
            ui.c.text(line, cx, cy, Ui.LICHEN, false);
            cy += 11;
        }
        cy += 8;
        ui.section("Documents", cx, cy, text, Ui.LICHEN);
        cy += SECTION;
        ui.button(cx, cy, "CGU", "link", act(() -> browse(Terms.TERMS_URL)));
        ui.button(cx + ui.buttonWidth("CGU", "link") + 6, cy, "Confidentialité", "link", act(() -> browse(Terms.PRIVACY_URL)));
        cy += 16 + 10;
        ui.section("Ton accord", cx, cy, text, Ui.LICHEN);
        cy += SECTION;
        cy = checkbox(ui, cx, cy, text, age, ageOk, () -> ageOk = !ageOk) + 6;
        checkbox(ui, cx, cy, text, read, readOk, () -> readOk = !readOk);

        // Pied : bande plus sombre, message à gauche, boutons à droite.
        int fy = y + h - foot;
        ui.hline(x + 2, x + w - 2, fy, Ui.ROOT);
        ui.c.fill(x + 1, fy + 1, x + w - 1, y + h - 2, 0x40000000);
        String accept = "Accepter et continuer";
        int bw = ui.buttonWidth(accept, "check"), by = fy + (foot - 16) / 2;
        boolean ready = ageOk && readOk && !Terms.busy();
        ui.button(x + w - pad - bw, by, accept, "check", ready ? act(Terms::accept) : null);
        int cancel = ui.buttonWidth("Annuler", null), left = x + w - pad - bw - 6 - cancel;
        ui.button(left, by, "Annuler", null, act(() -> show.accept(parent)));
        String note = Terms.error() != null ? Terms.error() : Terms.busy() ? "Un instant…" : null;
        if (note != null) ui.c.text(ui.fit(note, left - x - pad - 6), x + pad, by + 4, Terms.error() != null ? Ui.BERRY : Ui.LICHEN, false);
    }

    /** L'essentiel du règlement pour le chat, d'après sa section « Langage et chat » et ses voisines. */
    private static final String[] RULES = {
        "Respecte tout le monde : ni harcèlement ni haine.",
        "Un langage correct, sans insultes.",
        "Ni spam ni messages en majuscules.",
        "Pas de publicité pour un autre serveur.",
        "Rien de personnel sur les autres joueurs.",
    };

    /**
     * Règles du chat, une fois par compte avant la première conversation : l'essentiel du
     * règlement, numéroté dans un cadre enfoncé, le lien vers le règlement complet et l'accord.
     */
    private void rules(Ui ui, int width, int height) {
        final int pad = 10, head = 38, foot = 28, row = 16;
        int w = Math.min(width - 16, 300), text = w - 2 * pad;
        List<String> intro = ui.wrap("Le chat entre amis suit le règlement de Clover Games. L'essentiel :", text);
        List<String> read = ui.wrap("J'ai lu ces règles et je les respecterai.", text - 16);
        int body = intro.size() * 11 + 6 + RULES.length * row + 4 + 8 + 16 + 10 + boxHeight(read);
        int h = head + pad + body + pad + foot;
        int x = (width - w) / 2, y = Math.max(2, (height - h) / 2);
        ui.panel(x, y, w, h, Ui.BARK);

        ui.sunken(x + pad, y + pad, 18, 18);
        ui.icon("friends", x + pad + 5, y + pad + 5, Ui.LEAF_HI, 1);
        ui.c.text(ui.fit("§lRègles du chat", text - 26), x + pad + 26, y + pad, Ui.PAPER, true);
        ui.c.text(ui.fit("Avant ta première conversation", text - 26), x + pad + 26, y + pad + 10, Ui.LICHEN, false);
        ui.hline(x + 2, x + w - 2, y + head, Ui.ROOT);

        int cx = x + pad, cy = y + head + pad;
        for (String line : intro) {
            ui.c.text(line, cx, cy, Ui.LICHEN, false);
            cy += 11;
        }
        cy += 6;
        int listH = RULES.length * row + 4;
        ui.sunken(cx, cy, text, listH);
        for (int i = 0; i < RULES.length; i++) {
            int ry = cy + 2 + i * row;
            String n = (i + 1) + ".";
            ui.c.text(n, cx + 8, ry + 4, Ui.LEAF_HI, false);
            ui.c.text(ui.fit(RULES[i], text - 30), cx + 22, ry + 4, Ui.PAPER, false);
            if (i < RULES.length - 1) ui.hline(cx + 8, cx + text - 8, ry + row - 1, Ui.alpha(Ui.ROOT, 0xC0));
        }
        cy += listH + 8;
        ui.button(cx, cy, "Règlement complet", "link", act(() -> browse(Terms.RULES_URL)));
        cy += 16 + 10;
        checkbox(ui, cx, cy, text, read, rulesOk, () -> rulesOk = !rulesOk);

        int fy = y + h - foot;
        ui.hline(x + 2, x + w - 2, fy, Ui.ROOT);
        ui.c.fill(x + 1, fy + 1, x + w - 1, y + h - 2, 0x40000000);
        String go = "Discuter";
        int bw = ui.buttonWidth(go, "check"), by = fy + (foot - 16) / 2;
        ui.button(x + w - pad - bw, by, go, "check", rulesOk ? act(() -> {
            Terms.acceptChat();
            dialog = null;
            Runnable then = afterRules;
            afterRules = null;
            if (then != null) then.run();
        }) : null);
        int cancel = ui.buttonWidth("Annuler", null);
        ui.button(x + w - pad - bw - 6 - cancel, by, "Annuler", null, act(() -> {
            dialog = null;
            afterRules = null;
        }));
    }

    /** Hauteur d'une case et de son libellé de `lines` lignes. */
    private static int boxHeight(List<String> lines) {
        return Math.max(10, lines.size() * 11 - 2);
    }

    /** Case à cocher et son libellé sur plusieurs lignes, tout cliquable ; renvoie le bas. */
    private int checkbox(Ui ui, int x, int y, int w, List<String> lines, boolean on, Runnable toggle) {
        int h = boxHeight(lines);
        boolean hover = ui.area(x - 2, y - 2, w + 4, h + 4, act(toggle));
        // Carré plat de 9 px, ombre noire d'1 px à droite et en bas, coche de 7 px.
        ui.c.fill(x + 1, y + 1, x + 10, y + 10, 0xFF000000);
        ui.c.fill(x, y, x + 9, y + 9, on ? hover ? Ui.LEAF_HI : Ui.LEAF : hover ? 0xFF474747 : 0xFF323232);
        if (on) {
            for (int i = 0; i < 7; i++) {
                int py = y + (i <= 2 ? 4 + i : 8 - i);
                ui.c.fill(x + 1 + i, py, x + 2 + i, py + 1, Ui.TEXT);
            }
        }
        for (int i = 0; i < lines.size(); i++) ui.c.text(lines.get(i), x + 16, y + 1 + i * 11, on || hover ? Ui.PAPER : 0xFFD6D0C4, false);
        return y + h;
    }

    /** Réglages préremplis avec ceux du monde en cours, commandes coupées. */
    private void openSettings() {
        GameType current = minecraft.gameMode != null ? minecraft.gameMode.getPlayerMode() : GameType.SURVIVAL;
        mode = Math.max(0, Arrays.asList(MODES).indexOf(current));
        difficulty = minecraft.level != null ? Math.max(0, Arrays.asList(DIFFICULTIES).indexOf(minecraft.level.getDifficulty())) : 2;
        commands = false;
        dialog = Dialog.SETTINGS;
    }

    /** Fenêtre « Réglages du monde » avant d'héberger : mode des arrivants, difficulté, commandes. */
    private void settings(Ui ui, int width, int height) {
        IntegratedServer server = minecraft.getSingleplayerServer();
        if (server == null) {
            dialog = null;
            return;
        }
        // Déjà ouvert en LAN : Minecraft garde le mode et les commandes choisis alors.
        boolean published = server.isPublished(), hardcore = server.isHardcore();
        int w = Math.min(width - 20, 300), h = published ? 172 : 160;
        int[] at = window(ui, width, height, w, h, "host", Ui.GOLD_TOP, "Réglages du monde");
        int x = at[0], y = at[1];
        ui.c.text(ui.fit("« " + Friends.worldName(minecraft) + " » s'ouvre à tes amis ainsi.", w - 24), x + 12, y + 27, Ui.LICHEN, false);
        int cy = y + 44;
        ui.section("Mode de jeu des arrivants", x + 12, cy, w - 24, Ui.LICHEN);
        ui.segmented(x + 12, cy + 11, w - 24, MODE_LABELS, mode, published ? null : i -> {
            sound();
            mode = i;
        });
        cy += 34;
        ui.section("Difficulté", x + 12, cy, w - 24, Ui.LICHEN);
        ui.segmented(x + 12, cy + 11, w - 24, DIFFICULTY_LABELS, hardcore ? 3 : difficulty, hardcore ? null : i -> {
            sound();
            difficulty = i;
        });
        cy += 36;
        boolean hover = !published && ui.area(x + 8, cy - 2, w - 16, 16, act(() -> commands = !commands));
        if (hover) ui.c.fill(x + 8, cy - 2, x + w - 8, cy + 14, 0x0CF1ECE2);
        ui.c.text("Commandes", x + 12, cy + 2, published ? Ui.LICHEN : Ui.PAPER, false);
        ui.c.text("/gamemode, /tp…", x + 18 + ui.c.width("Commandes"), cy + 2, Ui.alpha(Ui.LICHEN, 0xB0), false);
        ui.toggle(x + w - 12 - 22, cy, commands && !published, hover);
        if (published) ui.c.text(ui.fit("Déjà ouvert en LAN : mode et commandes ne changent pas.", w - 24), x + 12, cy + 20, Ui.AMBER, false);
        int by = y + h - 24, go = ui.buttonWidth("Héberger", "host");
        ui.button(x + w - 12 - go, by, "Héberger", "host", act(() -> {
            Friends.host(minecraft, publish, MODES[mode], DIFFICULTIES[difficulty], commands);
            if (Friends.host() == Friends.Host.FAILED) dialog = null;
            else openInvite();
        }));
        ui.button(x + w - 12 - go - 8 - ui.buttonWidth("Annuler", null), by, "Annuler", null, act(() -> dialog = null));
    }

    private void openInvite() {
        query = "";
        inviteScroll = 0;
        dialog = Dialog.INVITE;
    }

    /** Fenêtre « Inviter des amis » : recherche, puis un bouton par ami, en ligne d'abord. */
    private void invite(Ui ui, int width, int height) {
        Friends.Host state = Friends.host();
        if (state == Friends.Host.IDLE) {
            dialog = null;
            return;
        }
        int w = Math.min(width - 20, 300), h = Math.min(height - 20, 240);
        int[] at = window(ui, width, height, w, h, "friends", Ui.LEAF_HI, "Inviter des amis");
        int x = at[0], y = at[1];
        String status = state == Friends.Host.OPEN ? "MONDE OUVERT" : state == Friends.Host.OPENING ? "OUVERTURE…" : "ÉCHEC";
        int statusColor = state == Friends.Host.OPEN ? Ui.LEAF_HI : state == Friends.Host.OPENING ? Ui.LICHEN : Ui.BERRY;
        ui.c.text(status, x + w - 12 - ui.c.width(status), y + 12, statusColor, false);
        ui.field(x + 12, y + 30, w - 24, query, "Rechercher un ami…", "search");
        int top = y + 56, bottom = y + h - 32;
        ui.hline(x + 2, x + w - 2, bottom + 2, Ui.ROOT);
        int done = ui.buttonWidth("Terminé", "check");
        ui.button(x + w - 12 - done, y + h - 24, "Terminé", "check", act(() -> dialog = null));
        if (state == Friends.Host.FAILED) {
            empty(ui, x, top, w, bottom - top, "x", false, "Monde pas ouvert aux amis", Ui.BERRY, Friends.hostError());
            return;
        }
        String q = query.toLowerCase(Locale.ROOT);
        List<Friends.Friend> online = new ArrayList<>(), offline = new ArrayList<>();
        for (Friends.Friend friend : Friends.friends()) {
            if (!friend.name.toLowerCase(Locale.ROOT).contains(q)) continue;
            (friend.status != null ? online : offline).add(friend);
        }
        if (online.isEmpty() && offline.isEmpty()) {
            boolean none = Friends.friends().isEmpty();
            empty(ui, x, top, w, bottom - top, none ? "friends" : "search", false, none ? "Pas encore d'amis Clover" : "Aucun ami ne correspond à « " + query + " »", Ui.PAPER, none ? "Ajoute-les depuis la page Amis." : null);
            return;
        }
        List<Object> items = new ArrayList<>();
        if (!online.isEmpty()) items.add("En ligne · " + online.size());
        items.addAll(online);
        if (!offline.isEmpty()) items.add("Hors ligne · " + offline.size());
        items.addAll(offline);
        boolean open = state == Friends.Host.OPEN;
        inviteScroll = list(ui, items, inviteScroll, x + 8, top, w - 20, bottom - 2, INVITE_ROW, !online.isEmpty(), (friend, ry) -> inviteRow(ui, (Friends.Friend) friend, x + 8, ry, w - 20, open));
        ui.scrollbar(x + w - 9, top, bottom - 2 - top, inviteScroll, shown, items.size());
    }

    private void inviteRow(Ui ui, Friends.Friend friend, int x, int y, int w, boolean open) {
        int h = INVITE_ROW - 2;
        if (ui.over(x, y, w, h)) ui.c.fill(x, y, x + w, y + h, 0x0CF1ECE2);
        ui.head(friend.name, x + 4, y + 2, 2, dot(friend.status));
        if (friend.status == null) ui.c.fill(x + 3, y + 1, x + 21, y + 19, 0x8014120F);
        int right = ui.buttonWidth("Réessayer", "refresh");
        ui.c.text(ui.fit(friend.name, w - 32 - right), x + 28, y + 6, friend.status == null ? Ui.LICHEN : Ui.PAPER, false);
        Friends.Invite invite = Friends.invitation(friend);
        int bx = x + w - 2;
        if (invite != null && invite.sent) {
            String sent = "Invité";
            ui.icon("check", bx - ui.c.width(sent) - 14, y + 6, Ui.LEAF_HI, 1);
            ui.c.text(sent, bx - ui.c.width(sent) - 2, y + 6, Ui.LEAF_HI, false);
        } else if (invite != null && invite.error == null) {
            ui.button(bx - ui.buttonWidth("Envoi…", null), y + 2, "Envoi…", null, null);
        } else if (invite != null) {
            if (ui.button(bx - right, y + 2, "Réessayer", "refresh", act(() -> {
                Friends.forgetInvite(friend);
                Friends.invite(friend);
            }))) ui.tip(invite.error);
        } else {
            int iw = ui.buttonWidth("Inviter", "plus");
            boolean over = ui.button(bx - iw, y + 2, "Inviter", "plus", open ? act(() -> Friends.invite(friend)) : null);
            if (over && !open) ui.tip("Ton monde s'ouvre encore…");
        }
    }

    // Captures

    private File screenshots() {
        return new File(minecraft.gameDirectory, "screenshots");
    }

    private void loadCaptures() {
        File[] files = screenshots().listFiles((dir, name) -> name.toLowerCase(Locale.ROOT).endsWith(".png"));
        List<File> list = files == null ? new ArrayList<>() : new ArrayList<>(Arrays.asList(files));
        list.sort((a, b) -> Long.compare(b.lastModified(), a.lastModified()));
        captures = list;
    }

    /** « 12 déc. · 14:03 ». */
    private static String date(File file) {
        return new SimpleDateFormat("d MMM · HH:mm", Locale.FRENCH).format(new Date(file.lastModified()));
    }

    private void captures(Ui ui, int x, int y, int w, int h) {
        List<File> files = captures;
        String status = files.isEmpty() ? null : files.size() + (files.size() > 1 ? " CAPTURES" : " CAPTURE");
        int top = header(ui, x, y, w, "picture", Ui.LEAF_HI, "Captures d'écran", status, Ui.LICHEN);
        int bottom = footer(ui, x, y, w, h);
        ui.button(x + 8, bottom, "Ouvrir le dossier", "folder", act(() -> {
            screenshots().mkdirs();
            open(screenshots(), false);
        }));
        int room = bottom - 8 - top;
        if (files.isEmpty()) {
            empty(ui, x, top, w, room, "picture", false, "Aucune capture pour l'instant", Ui.PAPER, "Appuie sur F2 en jeu pour en prendre une.");
            return;
        }
        int cardW = THUMB_W + 2, cardH = THUMB_H + 2 + 14, gap = 8;
        int cols = Math.max(1, (w - 20 + gap) / (cardW + gap)), rows = Math.max(1, (room + gap) / (cardH + gap));
        int total = (files.size() + cols - 1) / cols;
        scroll = Math.max(0, Math.min(scroll, total - rows));
        int gx = x + (w - (cols * (cardW + gap) - gap)) / 2;
        for (int r = 0; r < rows; r++) {
            for (int col = 0; col < cols; col++) {
                int index = (scroll + r) * cols + col;
                if (index >= files.size()) break;
                thumb(ui, files.get(index), index, gx + col * (cardW + gap), top + r * (cardH + gap));
            }
        }
        ui.scrollbar(x + w - 7, top, room, scroll, rows, total);
    }

    private void thumb(Ui ui, File file, int index, int x, int y) {
        boolean hover = ui.area(x, y, THUMB_W + 2, THUMB_H + 16, act(() -> {
            picture = index;
            copyStatus = null;
            dialog = Dialog.PICTURE;
        }));
        ui.c.fill(x, y, x + THUMB_W + 2, y + THUMB_H + 2, hover ? Ui.LEAF_HI : Ui.INK);
        photo(ui, file, x + 1, y + 1, THUMB_W, THUMB_H, false);
        ui.c.text(ui.fit(date(file), THUMB_W + 2), x, y + THUMB_H + 5, hover ? Ui.PAPER : Ui.LICHEN, false);
        if (hover) ui.tip(file.getName());
    }

    /** Capture en texture nette, à la définition de l'écran (taille d'interface × échelle). */
    private static boolean photo(Ui ui, File file, int x, int y, int w, int h, boolean full) {
        int scale = Blit.scale();
        // Au plus 1920 pixels de large : au-delà, la carte graphique garderait des mégaoctets pour rien.
        int pw = Math.min(w * scale, 1920), ph = Math.max(1, pw * h / Math.max(1, w));
        Pixels pixels = Pixels.picture(file, pw, ph, full);
        if (pixels.ready()) ui.c.image(pixels, x, y, w, h);
        else placeholder(ui, pixels, x, y, w, h);
        return pixels.ready();
    }

    private static void placeholder(Ui ui, Pixels pixels, int x, int y, int w, int h) {
        ui.c.fill(x, y, x + w, y + h, pixels.failed() ? Ui.SOIL : Ui.alpha(Ui.MOSS, 0x80 + Ui.pulse()));
        if (pixels.failed()) ui.icon("x", x + w / 2 - 4, y + h / 2 - 4, Ui.LICHEN, 1);
    }

    /** Image prête, sinon fond qui respire, ou croix si illisible. */
    static void image(Ui ui, Pixels pixels, int x, int y, int scale) {
        int w = pixels.width * scale, h = pixels.height * scale;
        if (pixels.ready()) {
            pixels.draw(ui.c, x, y, scale);
            return;
        }
        placeholder(ui, pixels, x, y, w, h);
    }

    private void showPicture(int index) {
        if (index != picture || dialog != Dialog.PICTURE) copyStatus = null;
        if (!captures.isEmpty()) picture = Math.max(0, Math.min(index, captures.size() - 1));
    }

    /** Capture en grand : précédente et suivante (aussi aux flèches), ouvrir, montrer, supprimer. */
    private void picture(Ui ui, int width, int height) {
        List<File> files = captures;
        if (files.isEmpty()) {
            dialog = null;
            return;
        }
        showPicture(picture);
        File file = files.get(picture);
        int w = width - 20, h = height - 20;
        int[] at = window(ui, width, height, w, h, "picture", Ui.LEAF_HI, ui.fit(file.getName(), w - (copyPicture == null ? 110 : 214)));
        int x = at[0], y = at[1];
        String count = (picture + 1) + " / " + files.size();
        ui.c.text(count, x + w - 12 - ui.c.width(count), y + 12, Ui.LICHEN, false);
        int aw = w - 24, ah = h - 30 - 34, pw = Math.min(aw, ah * 16 / 9), ph = pw * 9 / 16;
        int px = x + (w - pw) / 2, py = y + 28 + (ah - ph) / 2;
        ui.c.fill(px - 1, py - 1, px + pw + 1, py + ph + 1, Ui.INK);
        boolean ready = photo(ui, file, px, py, pw, ph, true);
        if (copyPicture != null) {
            String label = copyStatus == null ? "Copier l’image" : copyStatus;
            int button = ui.buttonWidth(label, null);
            ui.button(x + w - 24 - ui.c.width(count) - button, y + 7, label, null,
                    !ready || "Copie…".equals(copyStatus) ? null : act(() -> {
                copyStatus = "Copie…";
                copyPicture.accept(file, status -> {
                    if (picture < captures.size() && file.equals(captures.get(picture))) copyStatus = status;
                });
            }));
        }
        int by = y + h - 24, bx = x + 12;
        ui.button(bx, by, "", "back", picture > 0 ? act(() -> showPicture(picture - 1)) : null);
        ui.button(bx + 28, by, "", "play", picture < files.size() - 1 ? act(() -> showPicture(picture + 1)) : null);
        int close = ui.buttonWidth("Fermer", null), delete = ui.buttonWidth("Supprimer", "x");
        int reveal = ui.buttonWidth("Dossier", "folder"), view = ui.buttonWidth("Ouvrir", "play");
        int right = x + w - 12 - close;
        int dateRoom = right - 24 - delete - reveal - view - (bx + 60);
        if (dateRoom > 30) ui.c.text(ui.fit(date(file), dateRoom), bx + 60, by + 4, Ui.LICHEN, false);
        ui.button(right, by, "Fermer", null, act(() -> dialog = null));
        right -= 8 + delete;
        ui.button(right, by, "Supprimer", "x", act(() -> ask(new Confirm("Supprimer la capture ?", file.getName(), "Elle est effacée du disque, sans corbeille.", "Supprimer", () -> {
            if (!file.delete()) System.out.println("[cloverclient] capture non supprimée : " + file);
            loadCaptures();
            if (!captures.isEmpty()) dialog = Dialog.PICTURE;
        }, Dialog.PICTURE))));
        right -= 8 + reveal;
        ui.button(right, by, "Dossier", "folder", act(() -> open(file, true)));
        right -= 8 + view;
        ui.button(right, by, "Ouvrir", "play", act(() -> open(file, false)));
    }

    /** Ouvre `file` dans l'application du système, ou le montre dans son dossier (`reveal`). */
    /** Ouvre `url` dans le navigateur. */
    private static void browse(String url) {
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT);
        String[] command = os.contains("win") ? new String[] {"rundll32", "url.dll,FileProtocolHandler", url}
                : new String[] {os.contains("mac") ? "open" : "xdg-open", url};
        try {
            new ProcessBuilder(command).start();
        } catch (IOException e) {
            System.out.println("[cloverclient] ouverture impossible : " + e);
        }
    }

    private static void open(File file, boolean reveal) {
        String os = System.getProperty("os.name", "").toLowerCase(Locale.ROOT), path = file.getAbsolutePath();
        String[] command = os.contains("win") ? reveal ? new String[] {"explorer", "/select," + path} : new String[] {"explorer", path}
                : os.contains("mac") ? reveal ? new String[] {"open", "-R", path} : new String[] {"open", path}
                : new String[] {"xdg-open", reveal ? file.getParent() : path};
        try {
            new ProcessBuilder(command).start();
        } catch (IOException e) {
            System.out.println("[cloverclient] ouverture impossible : " + e);
        }
    }

    // Garde-robe

    private void wardrobe(Ui ui, int x, int y, int w, int h) {
        List<Wardrobe.Skin> skins = Wardrobe.skins();
        int count = capeTab ? Wardrobe.capes().size() : skins.size();
        String status = !Wardrobe.loaded() || count == 0 ? null : capeTab ? count + (count > 1 ? " CAPES" : " CAPE") : count + (count > 1 ? " SKINS" : " SKIN");
        int top = header(ui, x, y, w, "shirt", Ui.LEAF_HI, "Garde-robe", status, Ui.LICHEN);
        int bottom = footer(ui, x, y, w, h);
        if (trialSkin != null && (!skins.contains(trialSkin) || trialSkin.id.equals(Wardrobe.worn()))) trialSkin = null;
        if (trialCape != null && (trialCape.equals(Wardrobe.cape()) || !Wardrobe.loaded()
                || !trialCape.isEmpty() && Wardrobe.capes().stream().noneMatch(c -> c.id.equals(trialCape)))) trialCape = null;
        boolean busy = Wardrobe.loading() || Wardrobe.applying();
        boolean preview = trialSkin != null || trialCape != null;
        String refresh = w < 260 ? "" : "Actualiser";
        ui.button(x + 8, bottom, refresh, "refresh", busy ? null : act(() -> {
            trialSkin = null;
            trialCape = null;
            Wardrobe.refresh();
        }));
        ui.button(x + 14 + ui.buttonWidth(refresh, "refresh"), bottom, "Appliquer", null,
                busy || !preview ? null : act(() -> Wardrobe.apply(trialSkin, trialCape)));
        ui.segmented(x + 10, top - 2, Math.min(200, w - 20), WARDROBE_TABS, capeTab ? 1 : 0, i -> {
            capeTab = i == 1;
            scroll = 0;
        });
        top += 22;
        if (capeTab) {
            capes(ui, x, w, top, bottom);
            return;
        }
        String note = Wardrobe.wearError() != null ? Wardrobe.wearError() : Wardrobe.capeWearError();
        int listBottom = bottom - 8 - (note == null ? 0 : 16), room = listBottom - top;
        if (note != null) ui.c.text(ui.fit(note, w - 20), x + 10, listBottom + 4, Ui.BERRY, false);
        if (!Wardrobe.loaded()) {
            empty(ui, x, top, w, room, "shirt", true, "Chargement de ta garde-robe…", Ui.PAPER, null);
            return;
        }
        if (Wardrobe.error() != null) {
            empty(ui, x, top, w, room, "x", false, "Garde-robe indisponible", Ui.BERRY, Wardrobe.error());
            return;
        }
        if (skins.isEmpty()) {
            empty(ui, x, top, w, room, "shirt", false, "Ta garde-robe est vide", Ui.PAPER, "Ajoute des skins dans le launcher, onglet Skins.");
            return;
        }
        int gap = 6, cols = Math.max(1, (w - 20 + gap) / (CARD_W + gap)), rows = Math.max(1, (room + gap) / (CARD_H + gap));
        int total = (skins.size() + cols - 1) / cols;
        scroll = Math.max(0, Math.min(scroll, total - rows));
        int gx = x + (w - (cols * (CARD_W + gap) - gap)) / 2;
        for (int r = 0; r < rows; r++) {
            for (int col = 0; col < cols; col++) {
                int index = (scroll + r) * cols + col;
                if (index >= skins.size()) break;
                card(ui, skins.get(index), gx + col * (CARD_W + gap), top + r * (CARD_H + gap));
            }
        }
        ui.scrollbar(x + w - 7, top, room, scroll, rows, total);
    }

    /** Étiquette alignée à droite sur `right`. */
    private static void tag(Ui ui, int right, int y, String text, int color) {
        int pw = ui.c.width(text) + 8;
        ui.ring(right - pw, y, pw, 13, Ui.alpha(color, 0x80));
        ui.c.text(text, right - pw + 4, y + 3, color, false);
    }

    /** L'essayage reste local jusqu'au bouton Appliquer. */
    private void capes(Ui ui, int x, int w, int top, int bottom) {
        String note = Wardrobe.capeWearError() != null ? Wardrobe.capeWearError() : Wardrobe.wearError();
        int listBottom = bottom - 8 - (note == null ? 0 : 16), room = listBottom - top;
        if (note != null) ui.c.text(ui.fit(note, w - 20), x + 10, listBottom + 4, Ui.BERRY, false);
        if (!Wardrobe.loaded()) {
            empty(ui, x, top, w, room, "shirt", true, "Chargement de tes capes…", Ui.PAPER, null);
            return;
        }
        if (Wardrobe.capeError() != null) {
            empty(ui, x, top, w, room, "x", false, "Capes indisponibles", Ui.BERRY, Wardrobe.capeError());
            return;
        }
        List<Wardrobe.Cape> capes = Wardrobe.capes();
        if (capes.isEmpty()) {
            empty(ui, x, top, w, room, "shirt", false, "Aucune cape sur ce compte", Ui.PAPER, "Les capes s'obtiennent auprès de Mojang (évènements, Minecraft Live…).");
            return;
        }
        int total = capes.size() + 1, gap = 6, cols = Math.max(1, (w - 20 + gap) / (CARD_W + gap)), rows = Math.max(1, (room + gap) / (CARD_H + gap));
        int lines = (total + cols - 1) / cols;
        scroll = Math.max(0, Math.min(scroll, lines - rows));
        int gx = x + (w - (cols * (CARD_W + gap) - gap)) / 2;
        for (int r = 0; r < rows; r++) {
            for (int col = 0; col < cols; col++) {
                int index = (scroll + r) * cols + col;
                if (index >= total) break;
                capeCard(ui, index == 0 ? null : capes.get(index - 1), gx + col * (CARD_W + gap), top + r * (CARD_H + gap));
            }
        }
        ui.scrollbar(x + w - 7, top, room, scroll, rows, lines);
    }

    /** Les capes sont essayées sur le skin sélectionné, de dos. */
    private void capeCard(Ui ui, Wardrobe.Cape cape, int x, int y) {
        String id = cape == null ? "" : cape.id;
        boolean worn = id.equals(Wardrobe.cape()), wearing = id.equals(Wardrobe.capeWearing()), trial = id.equals(trialCape);
        boolean hover = !Wardrobe.applying() && !Wardrobe.loading() && ui.area(x, y, CARD_W, CARD_H,
                act(() -> trialCape = trial || worn ? null : id));
        ui.c.fill(x, y, x + CARD_W, y + CARD_H, trial ? Ui.GOLD_TOP : worn ? Ui.LEAF : hover ? Ui.LEAF_HI : Ui.INK);
        ui.c.fill(x + 1, y + 1, x + CARD_W - 1, y + CARD_H - 1, hover ? Ui.MOSS : Ui.SOIL);
        Wardrobe.Skin look = trialSkin != null ? trialSkin : Wardrobe.look();
        if (look != null && (cape == null || cape.texture != null)) {
            // Personnage de dos avec la cape, comme l'aperçu du launcher tourné.
            ui.c.fill(x + CARD_W / 2 - 12, y + 70, x + CARD_W / 2 + 12, y + 72, 0x40000000);
            image(ui, Pixels.back(look.id, look.texture, look.slim, cape == null ? null : cape.texture), x + (CARD_W - 32) / 2, y + 6, 2);
        } else if (cape == null) ui.icon("x", x + (CARD_W - 24) / 2, y + 22, Ui.alpha(Ui.LICHEN, 0x99), 3);
        else if (cape.texture != null) image(ui, Pixels.cape(cape.id, cape.texture), x + (CARD_W - 30) / 2, y + 10, 3);
        if (wearing) ui.c.fill(x + 1, y + 1, x + CARD_W - 1, y + CARD_H - 1, Ui.alpha(Ui.BARK, 0x60 + Ui.pulse()));
        String name = ui.fit(cape == null ? "Aucune" : cape.name, CARD_W - 6);
        ui.c.text(name, x + (CARD_W - ui.c.width(name)) / 2, y + 75, Ui.PAPER, false);
        String tag = wearing ? "Envoi…" : trial ? "Aperçu" : worn ? "Portée" : hover ? "Essayer" : "";
        ui.c.text(tag, x + (CARD_W - ui.c.width(tag)) / 2, y + 85, worn ? Ui.LEAF_HI : Ui.GOLD_TOP, false);
    }

    /** Un second clic sur le même skin annule l'essai. */
    private void card(Ui ui, Wardrobe.Skin skin, int x, int y) {
        boolean worn = skin.id.equals(Wardrobe.worn()), wearing = skin.id.equals(Wardrobe.wearing()), trial = skin == trialSkin;
        boolean hover = !Wardrobe.applying() && !Wardrobe.loading() && ui.area(x, y, CARD_W, CARD_H,
                act(() -> trialSkin = trial || worn ? null : skin));
        ui.c.fill(x, y, x + CARD_W, y + CARD_H, trial ? Ui.GOLD_TOP : worn ? Ui.LEAF : hover ? Ui.LEAF_HI : Ui.INK);
        ui.c.fill(x + 1, y + 1, x + CARD_W - 1, y + CARD_H - 1, hover ? Ui.MOSS : Ui.SOIL);
        // Ombre au sol sous le personnage.
        ui.c.fill(x + CARD_W / 2 - 12, y + 70, x + CARD_W / 2 + 12, y + 72, 0x40000000);
        image(ui, Pixels.skin(skin.id, skin.texture, skin.slim), x + (CARD_W - 32) / 2, y + 6, 2);
        if (wearing) ui.c.fill(x + 1, y + 1, x + CARD_W - 1, y + CARD_H - 1, Ui.alpha(Ui.BARK, 0x60 + Ui.pulse()));
        String name = ui.fit(skin.name, CARD_W - 6);
        ui.c.text(name, x + (CARD_W - ui.c.width(name)) / 2, y + 75, Ui.PAPER, false);
        String tag = wearing ? "Envoi…" : trial ? "Aperçu" : worn ? "Porté" : hover ? "Essayer" : skin.slim ? "Fin" : "Classique";
        int color = worn ? Ui.LEAF_HI : trial || hover ? Ui.GOLD_TOP : Ui.LICHEN;
        ui.c.text(tag, x + (CARD_W - ui.c.width(tag)) / 2, y + 85, color, false);
    }
}
