package fr.clovergames.client.ui;

import java.util.EnumSet;
import java.util.Set;
import static fr.clovergames.client.ui.Indicator.*;

/** Les préréglages modifient seulement le brouillon du profil ouvert. */
final class HudPresets {
    enum Preset {
        SOUP("PvP Soup", 64, EnumSet.of(FPS, LATENCY, KEYS, ARMOR, ITEMS)),
        SURVIVAL("Survie", 49, Profile.SURVIVAL.defaults),
        DUEL("Duel", 49, Profile.COMPETITIVE.defaults);

        final String label;
        final int width;
        final Set<Indicator> widgets;

        Preset(String label, int width, Set<Indicator> widgets) {
            this.label = label;
            this.width = width;
            this.widgets = widgets;
        }
    }

    static final Preset[] ALL = Preset.values();
    private final ClientSettings draft;
    private ClientSettings.Layout original;
    Preset active;

    HudPresets(ClientSettings draft) { this.draft = draft; }

    void apply(Preset preset) {
        if (original == null) original = draft.layout();
        ClientSettings.Layout layout = new ClientSettings.Layout(preset.widgets);
        layout.crosshair = original.crosshair;
        layout.tint = original.tint;
        layout.radius = original.radius;
        layout.keyboard = original.keyboard == Keystrokes.MOUSE_ONLY ? 0 : original.keyboard;
        layout.graph = original.graph;
        draft.profiles.put(draft.active, layout);
        active = preset;
    }

    void undo() {
        if (original != null) draft.profiles.put(draft.active, original);
        original = null;
        active = null;
    }
}
