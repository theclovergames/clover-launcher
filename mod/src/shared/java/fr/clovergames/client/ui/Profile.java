package fr.clovergames.client.ui;

import java.util.Set;
import static fr.clovergames.client.ui.Indicator.*;

enum Profile {
    PERSONAL("Personnel"),
    SURVIVAL("Survie", XYZ, HEADING, BIOME, TOOL, ARMOR),
    COMPETITIVE("Compétition", FPS, LATENCY, KEYS, CPS, EFFECTS),
    FRIENDS("Entre amis", SOCIAL, MEETING),
    PHOTO("Capture");

    final String label;
    final Set<Indicator> defaults;

    Profile(String label, Indicator... defaults) {
        this.label = label;
        this.defaults = java.util.EnumSet.noneOf(Indicator.class);
        java.util.Collections.addAll(this.defaults, defaults);
    }
}
