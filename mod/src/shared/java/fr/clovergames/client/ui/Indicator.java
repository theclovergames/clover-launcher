package fr.clovergames.client.ui;

enum Indicator {
    FPS("FPS", "120 FPS"),
    XYZ("Coordonnées", "X 128  Y 64  Z -32"),
    LATENCY("Latence", "42 ms"),
    HEADING("Direction", "Nord · 180°"),
    BIOME("Biome", "Plaines"),
    TOOL("Durabilité de l’outil", "Outil 32 %"),
    ARMOR("Armure", "Armure 85 / 76 / 82 / 54 %"),
    EFFECTS("Effets", "Vitesse 1:15"),
    ITEMS("Objets en main", "Pierre × 32"),
    KEYS("Touches", "Z Q S D"),
    CPS("Clics par seconde", "CPS 5 / 2"),
    CLOCK("Horloge", "14:35"),
    TIMER("Chronomètre", "Chrono 00:00"),
    SESSION("Temps de partie", "Partie 15:04"),
    SOCIAL("Amis et invitations", "2 mondes · 1 demande"),
    MEETING("Rendez-vous", "RDV devant · 30 m · 4 min"),
    GRAPH("Courbe de FPS", "120 FPS");

    static final Indicator[] ALL = values();
    final String label, example;

    Indicator(String label, String example) {
        this.label = label;
        this.example = example;
    }

    static int percent(int damage, int max) {
        return max <= 0 ? 0 : HudPosition.clamp((int) Math.ceil((max - damage) * 100.0 / max), 0, 100);
    }
}
