package fr.clovergames.client.ui;

import java.util.ArrayList;
import java.util.List;

/**
 * Briques de l'interface Clover, direction « Sous-bois » : surfaces à coins en escalier, contour
 * noir, lumière d'1 px en haut et tranche en bas, comme un bloc ; icônes et têtes en pixels. Tout se
 * dessine avec des rectangles pleins, donc pareil de la 1.14 à la 26.x.
 */
final class Ui {
    static final int INK = 0xFF050403;
    static final int NIGHT = 0x700A0907;
    static final int HUMUS = 0xF214120F;
    static final int BARK = 0xFF1C1914;
    static final int MOSS = 0xFF241F19;
    static final int SOIL = 0xFF100E0B;
    static final int ROOT = 0xFF2C2820;
    static final int PAPER = 0xFFF1ECE2;
    static final int LICHEN = 0xFF8A8477;
    static final int LEAF = 0xFF52A96C;
    static final int LEAF_HI = 0xFF7FD197;
    static final int GOLD_TOP = 0xFFFFD457;
    static final int GOLD_BOT = 0xFFF59E1B;
    static final int BERRY = 0xFFE5534F;
    static final int AMBER = 0xFFE0A63A;

    /** Texte et icône des boutons, avec leur ombre décalée d'1 px. */
    static final int TEXT = 0xFFE5E5E5, TEXT_OFF = 0xFF808080, TEXT_SHADOW = 0xFF181818;

    private static final class Hit {
        final int x0, y0, x1, y1;
        final Runnable action;
        /** Clic droit plutôt que gauche. */
        final boolean right;

        Hit(int x0, int y0, int x1, int y1, Runnable action, boolean right) {
            this.x0 = x0;
            this.y0 = y0;
            this.x1 = x1;
            this.y1 = y1;
            this.action = action;
            this.right = right;
        }
    }

    final Canvas c;
    final int mouseX, mouseY;
    private final List<Hit> hits;
    private final Hits owner;
    private String tip;

    Ui(Canvas c, int mouseX, int mouseY, List<Hit> hits, Hits owner) {
        this.c = c;
        this.mouseX = mouseX;
        this.mouseY = mouseY;
        this.hits = hits;
        this.owner = owner;
    }

    /** `color` avec l'opacité `alpha` (0–255). */
    static int alpha(int color, int alpha) {
        return alpha << 24 | color & 0xFFFFFF;
    }

    /** Opacité qui respire (chargement) : de 20 % à 45 % et retour, en 1,2 s. */
    static int pulse() {
        double phase = (System.currentTimeMillis() % 1200) / 1200.0 * 2 * Math.PI;
        return (int) (51 + 64 * (0.5 + 0.5 * Math.cos(phase)));
    }

    /** Infobulle de l'élément survolé, dessinée par `tooltip` à la fin de l'image. */
    void tip(String text) {
        tip = text;
    }

    /** Infobulle après 300 ms de survol, près de la souris et dans l'écran. */
    void tooltip(int width, int height) {
        if (tip == null || !tip.equals(owner.tip)) owner.tipSince = System.currentTimeMillis();
        owner.tip = tip;
        if (tip == null || System.currentTimeMillis() - owner.tipSince < 300) return;
        int w = c.width(tip) + 10, h = 15;
        int x = Math.max(2, Math.min(mouseX + 8, width - w - 2)), y = mouseY - h - 4 < 2 ? mouseY + 14 : mouseY - h - 4;
        ring(x, y, w, h, INK);
        inside(x, y, w, h, BARK);
        c.text(tip, x + 5, y + 4, PAPER, false);
    }

    /** Zones cliquables de la dernière image, remplies par `button` et `area`, et infobulle survolée. */
    static final class Hits {
        private List<Hit> list = new ArrayList<>();
        private String tip;
        private long tipSince;

        Ui frame(Canvas c, int mouseX, int mouseY) {
            list = new ArrayList<>();
            return new Ui(c, mouseX, mouseY, list, this);
        }

        boolean click(double x, double y) {
            return click(x, y, false);
        }

        boolean click(double x, double y, boolean right) {
            for (Hit hit : list) {
                if (hit.right == right && x >= hit.x0 && x < hit.x1 && y >= hit.y0 && y < hit.y1) {
                    hit.action.run();
                    return true;
                }
            }
            return false;
        }
    }

    boolean over(int x, int y, int w, int h) {
        return mouseX >= x && mouseX < x + w && mouseY >= y && mouseY < y + h;
    }

    /** Zone cliquable sans dessin ; renvoie le survol. */
    boolean area(int x, int y, int w, int h, Runnable action) {
        hits.add(new Hit(x, y, x + w, y + h, action, false));
        return over(x, y, w, h);
    }

    /** Zone du clic droit (menu contextuel), sans dessin. */
    void context(int x, int y, int w, int h, Runnable action) {
        hits.add(new Hit(x, y, x + w, y + h, action, true));
    }

    /** Contour noir à coins en escalier d'1 px, sans recouvrement (les fonds translucides restent nets). */
    void ring(int x, int y, int w, int h, int color) {
        c.fill(x + 2, y, x + w - 2, y + 1, color);
        c.fill(x + 2, y + h - 1, x + w - 2, y + h, color);
        c.fill(x, y + 2, x + 1, y + h - 2, color);
        c.fill(x + w - 1, y + 2, x + w, y + h - 2, color);
        c.fill(x + 1, y + 1, x + 2, y + 2, color);
        c.fill(x + w - 2, y + 1, x + w - 1, y + 2, color);
        c.fill(x + 1, y + h - 2, x + 2, y + h - 1, color);
        c.fill(x + w - 2, y + h - 2, x + w - 1, y + h - 1, color);
    }

    /** L'intérieur du contour : trois bandes. */
    void inside(int x, int y, int w, int h, int color) {
        c.fill(x + 2, y + 1, x + w - 2, y + 2, color);
        c.fill(x + 1, y + 2, x + w - 1, y + h - 2, color);
        c.fill(x + 2, y + h - 2, x + w - 2, y + h - 1, color);
    }

    /** Surface : contour, fond, lumière en haut, tranche en bas. */
    void panel(int x, int y, int w, int h, int fill) {
        ring(x, y, w, h, INK);
        inside(x, y, w, h, fill);
        c.fill(x + 2, y + 1, x + w - 2, y + 2, 0x12FFFFFF);
        c.fill(x + 2, y + h - 2, x + w - 2, y + h - 1, 0x59000000);
    }

    /** Champ enfoncé, sans lumière. */
    void sunken(int x, int y, int w, int h) {
        ring(x, y, w, h, INK);
        inside(x, y, w, h, SOIL);
    }

    void hline(int x0, int x1, int y, int color) {
        c.fill(x0, y, x1, y + 1, color);
    }

    int buttonWidth(String label, String icon) {
        return c.width(label) + (icon == null ? 0 : (label.isEmpty() ? 8 : 16)) + 14;
    }

    /**
     * Bloc de bouton : fond plat cerné de noir, ombre noire de 2 px en bas à droite (sauf
     * désactivé, posé à plat) ; s'éclaircit au survol.
     */
    void block(int x, int y, int w, int h, boolean hover, boolean enabled) {
        int fill = !enabled ? 0xFF2A2A2A : hover ? 0xFF484848 : 0xFF383838;
        int light = !enabled ? 0xFF333333 : hover ? 0xFF606060 : 0xFF505050;
        int dark = !enabled ? 0xFF222222 : hover ? 0xFF363636 : 0xFF2A2A2A;
        c.fill(x, y, x + w, y + h, 0xFF000000);
        c.fill(x + 1, y + 1, x + w - 1, y + h - 1, dark);
        c.fill(x + 1, y + 1, x + w - 2, y + h - 3, fill);
        c.fill(x + 1, y + 1, x + w - 2, y + 2, light);
        c.fill(x + 1, y + 2, x + 2, y + h - 3, light);
    }

    /** Texte de bouton : clair, ombre sombre d'1 px. */
    void label(String text, int x, int y, boolean enabled) {
        c.text(text, x + 1, y + 1, TEXT_SHADOW, false);
        c.text(text, x, y, enabled ? TEXT : TEXT_OFF, false);
    }

    /** Icône de bouton, ombrée comme son texte. */
    void glyph(String name, int x, int y, boolean enabled) {
        icon(name, x + 1, y + 1, TEXT_SHADOW, 1);
        icon(name, x, y, enabled ? TEXT : TEXT_OFF, 1);
    }

    /**
     * Bouton de 16 px de haut : s'éclaircit au survol ; sans `action`, posé à plat, estompé et
     * inerte. Renvoie le survol, même désactivé (pour en donner la raison en infobulle).
     */
    boolean button(int x, int y, String label, String icon, Runnable action) {
        int w = buttonWidth(label, icon), h = 16;
        boolean over = over(x, y, w, h);
        boolean hover = action != null && area(x, y, w, h, action);
        block(x, y, w, h, hover, action != null);
        // Texte à gauche, icône à droite (seule, centrée).
        label(label, x + 6, y + 4, action != null);
        if (icon != null) glyph(icon, label.isEmpty() ? x + (w - 8) / 2 : x + w - 15, y + 4, action != null);
        return over;
    }

    /** Cadre d'1 px. */
    void outline(int x, int y, int w, int h, int color) {
        c.fill(x, y, x + w, y + 1, color);
        c.fill(x, y + h - 1, x + w, y + h, color);
        c.fill(x, y + 1, x + 1, y + h - 1, color);
        c.fill(x + w - 1, y + 1, x + w, y + h - 1, color);
    }

    /**
     * Choix exclusif en boutons collés, sur `w` px : le choisi éclairci et cerné de blanc ; sans
     * `pick`, posé à plat et inerte.
     */
    void segmented(int x, int y, int w, String[] labels, int selected, java.util.function.IntConsumer pick) {
        int gap = 3, each = (w - gap * (labels.length - 1)) / labels.length;
        for (int i = 0; i < labels.length; i++) {
            int sx = x + i * (each + gap), choice = i;
            boolean on = i == selected;
            boolean hover = pick != null && !on && area(sx, y, each, 16, () -> pick.accept(choice));
            block(sx, y, each, 16, hover || on, pick != null);
            if (on) outline(sx, y, each, 16, pick != null ? TEXT : TEXT_OFF);
            String label = fit(labels[i], each - 6);
            label(label, sx + (each - c.width(label)) / 2, y + 4, pick != null);
        }
    }

    /** Interrupteur 22 × 12 : curseur à droite et vert quand activé. */
    void toggle(int x, int y, boolean on, boolean hover) {
        c.fill(x, y, x + 22, y + 12, INK);
        c.fill(x + 1, y + 1, x + 21, y + 11, on ? hover ? LEAF_HI : LEAF : hover ? 0xFF3E382F : 0xFF2F2A23);
        int knob = on ? x + 12 : x + 2;
        c.fill(knob, y + 2, knob + 8, y + 10, PAPER);
        c.fill(knob, y + 9, knob + 8, y + 10, 0xFFB8B1A4);
    }

    /**
     * Champ de saisie enfoncé : icône `icon` (ou aucune), texte (sa fin s'il déborde) et curseur
     * clignotant, ou indication estompée.
     */
    void field(int x, int y, int w, String text, String placeholder, String icon) {
        int h = 18;
        c.fill(x, y, x + w, y + h, INK);
        c.fill(x + 1, y + 1, x + w - 1, y + h - 1, SOIL);
        if (icon != null) icon(icon, x + 6, y + 5, LICHEN, 1);
        int tx = icon != null ? x + 19 : x + 6, room = x + w - 8 - tx;
        if (text.isEmpty()) c.text(fit(placeholder, room - 4), tx + (icon != null ? 4 : 0), y + 5, alpha(LICHEN, 0x99), false);
        String shown = text;
        while (c.width(shown) > room && !shown.isEmpty()) shown = shown.substring(1);
        c.text(shown, tx, y + 5, PAPER, false);
        if (System.currentTimeMillis() / 500 % 2 == 0) {
            int cx = tx + c.width(shown);
            c.fill(cx + 1, y + 4, cx + 2, y + 14, PAPER);
        }
    }

    /** Titre de section : capitales, puis un filet jusqu'à `x + w`. */
    void section(String text, int x, int y, int w, int color) {
        label(text, x, y, color);
        int end = x + c.width(text.toUpperCase(java.util.Locale.ROOT)) + 6;
        if (end < x + w) hline(end, x + w, y + 3, ROOT);
    }

    /** Barre de défilement de 2 px : `first` à `first + shown` sur `total` éléments. */
    void scrollbar(int x, int y, int h, int first, int shown, int total) {
        if (shown >= total) return;
        c.fill(x, y, x + 2, y + h, 0x18F1ECE2);
        int thumb = Math.max(8, h * shown / total), top = y + (h - thumb) * first / Math.max(1, total - shown);
        c.fill(x, top, x + 2, top + thumb, LICHEN);
    }

    void label(String text, int x, int y, int color) {
        c.text(text.toUpperCase(java.util.Locale.ROOT), x, y, color, false);
    }

    /** `text` raccourci avec « … » pour tenir en `max` px. */
    /** `text` coupé aux espaces en lignes de `max` px au plus. */
    List<String> wrap(String text, int max) {
        List<String> lines = new ArrayList<>();
        String line = "";
        for (String word : text.split(" ")) {
            String next = line.isEmpty() ? word : line + " " + word;
            if (!line.isEmpty() && c.width(next) > max) {
                lines.add(line);
                line = word;
            } else {
                line = next;
            }
        }
        if (!line.isEmpty()) lines.add(line);
        return lines;
    }

    String fit(String text, int max) {
        if (c.width(text) <= max) return text;
        while (!text.isEmpty() && c.width(text + "…") > max) text = text.substring(0, text.length() - 1);
        return text + "…";
    }

    // Icônes pixel 8×8, les mêmes que la maquette de la direction artistique.
    private static final String[] FRIENDS = {"...##...", "..####..", "..####..", "...##...", "........", ".######.", "########", "########"};
    private static final String[] HOST = {"...##...", "..####..", ".######.", "########", ".######.", ".##..##.", ".##..##.", ".##..##."};
    private static final String[] PLAY = {".#......", ".##.....", ".###....", ".####...", ".####...", ".###....", ".##.....", ".#......"};
    private static final String[] COPY = {"#####...", "#...#...", "#.#####.", "#.#...#.", "###...#.", "..#...#.", "..#####.", "........"};
    private static final String[] CHECK = {"........", ".......#", "......##", "#....##.", "##..##..", ".####...", "..##....", "........"};
    private static final String[] X = {"##....##", ".##..##.", "..####..", "...##...", "..####..", ".##..##.", "##....##", "........"};
    private static final String[] REFRESH = {"..####.#", ".#....##", "#....###", "#.......", "#......#", ".#....#.", "..####..", "........"};
    private static final String[] PICTURE = {"........", "########", "#......#", "#....#.#", "#..#...#", "#.###.##", "########", "........"};
    private static final String[] SHIRT = {".##..##.", "########", "########", "#.####.#", "..####..", "..####..", "..####..", "........"};
    private static final String[] PLUS = {"........", "...##...", "...##...", ".######.", ".######.", "...##...", "...##...", "........"};
    private static final String[] SEARCH = {".####...", "#....#..", "#....#..", "#....#..", ".####...", ".....#..", "......#.", ".......#"};
    private static final String[] FOLDER = {"###.....", "#..#####", "#......#", "#......#", "#......#", "#......#", "########", "........"};
    // Réactions du chat, en couleur.
    private static final String[] HEART = {".##.##..", "#######.", "#######.", "#######.", ".#####..", "..###...", "...#....", "........"};
    private static final String[] LAUGH = {"..####..", ".######.", "#.#..#.#", "########", "#......#", "##....##", ".######.", "..####.."};
    private static final String[] WOW = {"..####..", ".######.", "##.##.##", "########", "###..###", "###..###", ".######.", "..####.."};
    private static final String[] SAD = {"..####..", ".######.", "##.##.##", "########", "###..###", "##.##.##", ".######.", "..####.."};
    private static final String[] ANGRY = {"..####..", ".#.##.#.", "##.##.##", "########", "###..###", "##.##.##", ".######.", "..####.."};
    private static final String[] THUMB = {"....#...", "...##...", "...##...", "######..", "#.####..", "#.####..", "#.###...", "........"};
    private static final String[] CLOVER = {".##..##.", "###..###", "###..###", "...##...", "###..###", "###..###", ".##..##.", "........"};
    private static final String[] LINK = {"..######", "......##", ".....#.#", "....#..#", "...#....", "..#.....", ".#......", "#......."};
    private static final String[] BACK = {"....#...", "...##...", "..###...", ".####...", ".####...", "..###...", "...##...", "....#..."};

    private static String[] bitmap(String name) {
        switch (name) {
            case "friends": return FRIENDS;
            case "host": return HOST;
            case "play": return PLAY;
            case "copy": return COPY;
            case "check": return CHECK;
            case "x": return X;
            case "refresh": return REFRESH;
            case "picture": return PICTURE;
            case "shirt": return SHIRT;
            case "plus": return PLUS;
            case "search": return SEARCH;
            case "folder": return FOLDER;
            case "back": return BACK;
            case "link": return LINK;
            case "controls": return CONTROLS;
            case "clover": return CLOVER;
            case "heart": return HEART;
            case "laugh": return LAUGH;
            case "wow": return WOW;
            case "sad": return SAD;
            case "angry": return ANGRY;
            case "thumb": return THUMB;
            default: throw new IllegalArgumentException(name);
        }
    }

    /** Même réaction, au sélecteur de variante (U+FE0F) près. */
    static boolean sameReaction(String a, String b) {
        return a != null && b != null && a.replace("\uFE0F", "").equals(b.replace("\uFE0F", ""));
    }

    /**
     * Réaction du chat en 8 × 8 : les six du launcher en pixels colorés (la police du jeu n'a pas
     * d'émojis), une autre en texte.
     */
    void reaction(String emoji, int x, int y) {
        String key = emoji.replace("\uFE0F", "");
        if (key.equals("\u2764")) icon("heart", x, y, BERRY, 1);
        else if (key.equals("\uD83D\uDE02")) icon("laugh", x, y, GOLD_TOP, 1);
        else if (key.equals("\uD83D\uDE2E")) icon("wow", x, y, GOLD_TOP, 1);
        else if (key.equals("\uD83D\uDE22")) icon("sad", x, y, 0xFF8FC1F2, 1);
        else if (key.equals("\uD83D\uDE21")) icon("angry", x, y, 0xFFF07A4A, 1);
        else if (key.equals("\uD83D\uDC4D")) icon("thumb", x, y, 0xFFF2C27A, 1);
        else c.text(emoji, x, y, PAPER, false);
    }

    private static final String[] CONTROLS = {"..##....", "########", "..##....", ".....##.", "########", ".....##.", ".##.....", "########"};

    void icon(String name, int x, int y, int color, int scale) {
        String[] rows = bitmap(name);
        for (int row = 0; row < rows.length; row++) {
            for (int col = 0; col < rows[row].length(); col++) {
                if (rows[row].charAt(col) == '#') c.fill(x + col * scale, y + row * scale, x + (col + 1) * scale, y + (row + 1) * scale, color);
            }
        }
    }

    private static final String[] FACE = {"hhhhhhhh", "hhhhhhhh", "hssssssh", "ssssssss", "swessews", "ssssssss", "sssmmsss", "ssssssss"};

    /**
     * Tête de joueur 8×8 (son skin par minotar ; tirée du pseudo en attendant ou sans réseau),
     * `scale` px par pixel, contour noir, pastille de statut `dot` (0 : aucune).
     */
    void head(String name, int x, int y, int scale, int dot) {
        Pixels real = Pixels.head(name);
        float hue = Math.floorMod(name.hashCode(), 360);
        int skin = hsl(hue, .45f, .62f), hair = hsl(hue, .40f, .26f), mouth = hsl(hue, .35f, .40f);
        int size = 8 * scale;
        // Ombre décalée, comme celle des icônes.
        c.fill(x + scale, y + scale, x + size + scale, y + size + scale, TEXT_SHADOW);
        if (real.ready()) real.draw(c, x, y, scale);
        else for (int row = 0; row < 8; row++) {
            for (int col = 0; col < 8; col++) {
                char p = FACE[row].charAt(col);
                int color = p == 'h' ? hair : p == 's' ? skin : p == 'w' ? 0xFFFFFFFF : p == 'e' ? 0xFF1D2A44 : mouth;
                c.fill(x + col * scale, y + row * scale, x + (col + 1) * scale, y + (row + 1) * scale, color);
            }
        }
        if (dot != 0) {
            c.fill(x + size - 3, y + size - 3, x + size + 2, y + size + 2, INK);
            c.fill(x + size - 2, y + size - 2, x + size + 1, y + size + 1, dot);
        }
    }

    static int hsl(float h, float s, float l) {
        float a = s * Math.min(l, 1 - l);
        return 0xFF000000 | channel(h, a, l, 0) << 16 | channel(h, a, l, 8) << 8 | channel(h, a, l, 4);
    }

    private static int channel(float h, float a, float l, int n) {
        float k = (n + h / 30) % 12;
        return Math.round(255 * (l - a * Math.max(-1, Math.min(Math.min(k - 3, 9 - k), 1))));
    }
}
