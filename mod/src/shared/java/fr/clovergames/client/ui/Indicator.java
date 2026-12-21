package fr.clovergames.client.ui;

enum Indicator {
    FPS("FPS", "120 FPS", "Suis la fluidité du jeu en temps réel."),
    KEYS("Touches", "", "Mouvements, saut et CPS par bouton."),
    XYZ("Coordonnées", "X 128  Y 64  Z -32", "Position sur les axes X, Y et Z."),
    LATENCY("Latence", "42 ms", "Délai du serveur en ms."),
    HEADING("Direction", "Nord · 180°", "Orientation et angle de vue."),
    BIOME("Biome", "Plaines", "Nom du biome actuel."),
    TOOL("Durabilité de l’outil", "Outil 32 %", "Durabilité restante de l’outil en main."),
    ARMOR("Armure", "Armure 85 / 76 / 82 / 54 %", "Durabilité du casque jusqu’aux bottes."),
    EFFECTS("Effets", "Vitesse 1:15", "Effets actifs et temps restant."),
    ITEMS("Objets en main", "Pierre × 32", "Nom et quantité de l’objet tenu."),
    CLOCK("Horloge", "14:35", "Heure locale de ton ordinateur."),
    TIMER("Chronomètre", "Chrono 00:00", "Mesure une durée avec pause et reprise."),
    SESSION("Temps de partie", "Partie 15:04", "Durée depuis ton entrée dans le monde."),
    SOCIAL("Amis et invitations", "2 mondes · 1 demande", "Mondes ouverts, messages et demandes."),
    MEETING("Rendez-vous", "RDV devant · 30 m · 4 min", "Direction et distance du point suivi.");

    static final Indicator[] ALL = values();
    final String label, example, description;

    Indicator(String label, String example, String description) {
        this.label = label;
        this.example = example;
        this.description = description;
    }

    String cardLabel(HudCanvas c, int width) {
        if (c.width(label) <= width) return label;
        if (this == TOOL) return "Durabilité";
        if (this == SOCIAL) return "Amis";
        if (this == SESSION) return "Partie";
        return HudRenderer.fit(c, label, width);
    }

    static int percent(int damage, int max) {
        return max <= 0 ? 0 : HudPosition.clamp((int) Math.ceil((max - damage) * 100.0 / max), 0, 100);
    }
}
