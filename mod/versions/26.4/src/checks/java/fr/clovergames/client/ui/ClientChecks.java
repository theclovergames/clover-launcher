package fr.clovergames.client.ui;

/** Scénarios sans fenêtre, sans compte et sans accès réseau, lancés par :26.4:clientChecks. */
public final class ClientChecks {
    public static void main(String[] args) {
        Zoom zoom = new Zoom();
        zoom.press(false, 3);
        assert zoom.active();
        assert zoom.scroll(1, 12);
        for (int i = 0; i < 50; i++) zoom.scroll(1, 12);
        assert zoom.update(1, 150) == 12;
        zoom.scroll(-1, 12);
        assert zoom.update(.016, 150) < 12;
        zoom.release(false);
        assert !zoom.active() && !zoom.scroll(-1, 12);
        assert zoom.update(.2, 150) == 1;
        zoom.press(true, 3);
        zoom.release(true);
        assert zoom.active();
        zoom.press(true, 3);
        assert !zoom.active();
        zoom.press(false, 4);
        assert zoom.update(0, 0) == 4;
        zoom.reset();
        assert zoom.factor() == 1 && !zoom.active();
        for (int fps : new int[]{30, 60, 144}) {
            zoom.press(false, 3);
            for (int frame = 0; frame < Math.ceil(.15 * fps); frame++) zoom.update(1d / fps, 150);
            assert Math.abs(zoom.factor() - 3) < 1e-6;
            zoom.reset();
        }
        HudPosition pos = new HudPosition();
        pos.place(311, -8, 320, 240, 66, 14);
        assert pos.x(320, 66) == 250 && pos.y(240, 14) == 4;
        assert pos.x(960, 66) == 890;
        pos.place(127, 113, 320, 240, 66, 14);
        assert pos.x(960, 66) == 447 && pos.y(540, 14) == 263;
        pos.place(8, 217, 320, 240, 66, 14);
        assert pos.y(540, 14) == 517;
        assert pos.x(48, 66) >= 0;
        // De face, un angle négatif oriente le personnage vers la droite de l'écran.
        assert Rotation.drag(0, 15) == -30;
        assert Rotation.drag(0, -15) == 30;
        assert Rotation.drag(0, 180) == 0;
        assert Rotation.drag(15, -360) == 15;
        assert Rotation.head(180, 90) == 0;
        assert Math.abs(Rotation.head(0, 200)) <= 35;
        long now = 1_800_000_000_000L;
        Meeting point = Meeting.parse("Rendez-vous Clover · minecraft:overworld · X -31 Y 70 Z 100", now, now);
        assert point != null && point.x == -31 && point.y == 70 && point.z == 100;
        assert Meeting.parse(point.text(), now, now + 600_000) == null;
        assert Meeting.parse(point.text(), now + 60_000, now) == null;
        assert Meeting.parse(point.text().replace("-31", "32000000"), now, now) == null;
        assert Meeting.parse(point.text() + " faux", now, now) == null;
        assert point.arrived(-30, 71, 100) && !point.arrived(-31, 82, 100);
        assert point.bearing(-31, 50, 0).equals("devant");
        assert point.bearing(-31, 50, 90).equals("gauche");
        assert point.bearing(-31, 50, -90).equals("droite");
        assert point.bearing(-31, 50, 180).equals("derrière");
        Clicks clicks = new Clicks();
        clicks.press(0);
        clicks.press(850);
        assert clicks.count(999) == 2 && clicks.count(1000) == 1 && clicks.count(1850) == 0;
        clicks.button(true, 2000);
        assert clicks.active(3000) && clicks.count(3000) == 0;
        clicks.button(false, 3100);
        assert !clicks.active(3100);
        checkHud();
        checkHudSurfaces();
        assert Indicator.percent(90, 100) == 10 && Indicator.percent(99, 100) == 1;
        assert Indicator.percent(0, 0) == 0 && Indicator.percent(0, 300) == 100;
        var settings = ClientSettings.parse("{\"fps\":{\"enabled\":true,\"scale\":150},\"coords\":{\"position\":{\"offsetY\":37}}}");
        assert settings.widget(Indicator.FPS).enabled && settings.widget(Indicator.FPS).scale == 150;
        assert settings.widget(Indicator.XYZ).position.offsetY == 37;
        settings.servers.put("serveur-test", Profile.SURVIVAL);
        settings.outfits("compte-test").put("Lune", new ClientSettings.Outfit("A", "B"));
        settings.enter("serveur-test");
        assert settings.active == Profile.SURVIVAL && settings.widget(Indicator.XYZ).enabled;
        String code = settings.layout().exportCode();
        assert !code.contains("compte-test") && !code.contains("serveur-test") && !code.contains("Lune");
        assert ClientSettings.Layout.importCode(code).get(Indicator.XYZ).enabled;
        assert ClientSettings.Layout.importCode("Clover-HUD-1 {}") == null;
        assert ClientSettings.Layout.importCode(code + "x".repeat(16500)) == null;
        var old = new com.google.gson.JsonObject();
        for (String id : "FPS XYZ LATENCY HEADING BIOME TOOL ARMOR EFFECTS ITEMS KEYS CPS CLOCK TIMER SESSION SOCIAL MEETING GRAPH".split(" ")) {
            old.add(id, new com.google.gson.JsonObject());
        }
        old.getAsJsonObject("GRAPH").addProperty("enabled", true);
        old.getAsJsonObject("GRAPH").addProperty("scale", 175);
        old.getAsJsonObject("CPS").addProperty("enabled", true);
        String legacy = "{\"widgets\":" + old + "}";
        var migrated = ClientSettings.Layout.importCode("Clover-HUD-1 " + legacy);
        assert migrated != null && migrated.graph && migrated.get(Indicator.FPS).enabled;
        assert migrated.get(Indicator.FPS).scale == 175 && migrated.get(Indicator.KEYS).enabled;
        assert migrated.keyboard == Keystrokes.MOUSE_ONLY && Indicator.ALL.length == 15;
        migrated.get(Indicator.FPS).enabled = false;
        var restored = ClientSettings.Layout.importCode(migrated.exportCode());
        assert restored.graph && !restored.get(Indicator.FPS).enabled;
        old.getAsJsonObject("FPS").addProperty("enabled", true);
        old.getAsJsonObject("KEYS").addProperty("enabled", true);
        for (String id : new String[]{"KEYS", "CLOCK", "TIMER"}) {
            var position = new com.google.gson.JsonObject();
            position.addProperty("anchorX", 2);
            position.addProperty("offsetX", -6);
            position.addProperty("offsetY", id.equals("KEYS") ? 6 : id.equals("CLOCK") ? 46 : 173);
            old.getAsJsonObject(id).add("position", position);
            old.getAsJsonObject(id).addProperty("enabled", true);
        }
        var combined = ClientSettings.parse("{\"profiles\":{\"PERSONAL\":{\"widgets\":" + old
                + "}},\"favorites\":[\"module/graph\",\"module/cps.color\"]}");
        assert combined.widget(Indicator.FPS).scale == 100 && combined.layout().graph;
        assert combined.layout().keyboard == 0 && combined.favorites.contains("module/fps.graph");
        assert combined.favorites.contains("module/keys.color");
        int clockY = combined.widget(Indicator.CLOCK).position.offsetY;
        assert clockY >= combined.widget(Indicator.KEYS).position.offsetY + 80;
        assert combined.widget(Indicator.TIMER).position.offsetY == 173;
        String shared = combined.layout().exportCode();
        assert shared.contains("\"GRAPH\"") && shared.contains("\"CPS\"");
        assert ClientSettings.Layout.importCode(shared).get(Indicator.CLOCK).position.offsetY == clockY;
        old.remove("CPS");
        assert ClientSettings.Layout.importCode("Clover-HUD-1 {\"widgets\":" + old + "}") == null;
        var draft = settings.copy();
        draft.widget(Indicator.XYZ).enabled = false;
        assert settings.widget(Indicator.XYZ).enabled;
        settings.enter(null);
        assert settings.active == Profile.PERSONAL && !settings.widget(Indicator.XYZ).enabled;
        assert settings.outfits("autre-compte").isEmpty();
        assert HudPosition.clamp(-2, 0, 3) == 0 && HudPosition.clamp(40, 0, 3) == 3;
        assert settings.copy().outfits("compte-test").get("Lune").cape().equals("B");
        assert settings.copy().outfits("compte-test").get("Lune").skin().equals("A");
        assert settings.interfaceKey == com.mojang.blaze3d.platform.InputConstants.KEY_RSHIFT;
        assert settings.zoomKey == com.mojang.blaze3d.platform.InputConstants.KEY_C;
        System.out.println("Clover 26.4 : HUD, rotation, ancrages, zoom, rendez-vous, clics, usure, profils et migration vérifiés.");
    }

    private static void checkHudSurfaces() {
        var layers = new java.util.ArrayList<Integer>();
        var canvas = new HudCanvas() {
            public void fill(int x, int y, int endX, int endY, int color) {
                if (x <= 20 && endX > 20 && y <= 8 && endY > 8) layers.add(color);
            }
            public void text(String label, int x, int y, int color, boolean shadow) {}
            public int width(String label) { return label.length() * 6; }
        };
        // Une bordure pleine sous le panneau masquerait le monde malgré la transparence du fond.
        HudStyle.frame(canvas, 0, 0, 60, 32);
        assert layers.size() == 1 && layers.getFirst() >>> 24 < 255;
        layers.clear();
        HudStyle.tab(canvas, 0, 0, 60, "HUD", false, true, 0);
        assert !layers.isEmpty();
        for (int color : layers) assert (color >> 16 & 255) == (color >> 8 & 255) && (color >> 8 & 255) == (color & 255);
    }

    private static void checkHud() {
        var renderer = new HudRenderer();
        var labels = new java.util.ArrayList<String>();
        var canvas = new HudCanvas() {
            public void fill(int x, int y, int endX, int endY, int color) {
                assert x >= 0 && y >= 0 && endX <= 320 && endY <= 240;
            }
            public void text(String label, int x, int y, int color, boolean shadow) { labels.add(label); }
            public int width(String label) { return label.length() * 6; }
        };
        var layout = new ClientSettings.Layout(Profile.COMPETITIVE);
        renderer.keys.bind("w", "a", "s", "d", "Space");
        var box = renderer.draw(canvas, 320, 240, layout, Indicator.KEYS, "", true, false);
        assert box.height == 80 && box.contains(box.x + 10, box.y + 75);
        assert labels.equals(java.util.List.of("W", "A", "S", "D", "Espace", "Gauche", "0 CPS", "Droit", "0 CPS"));
        labels.clear();
        layout.keyboard = 1;
        renderer.preview(canvas, 0, 0, 140, 90, layout, Indicator.KEYS);
        assert labels.containsAll(java.util.List.of("Z", "Q", "7 CPS", "2 CPS"));
        labels.clear();
        layout.keyboard = Keystrokes.MOUSE_ONLY;
        assert renderer.draw(canvas, 320, 240, layout, Indicator.KEYS, "", false, false).height == 24;
        assert labels.size() == 4;
        var fps = renderer.draw(canvas, 320, 240, layout, Indicator.FPS, "60 FPS", true, false);
        layout.graph = true;
        renderer.sample(60);
        assert renderer.draw(canvas, 320, 240, layout, Indicator.FPS, "60 FPS", true, false).width > fps.width;
        var draft = new ClientSettings();
        var original = draft.layout();
        original.crosshair = 2;
        original.keyboard = 2;
        var presets = new HudPresets(draft);
        presets.apply(HudPresets.Preset.SOUP);
        assert draft.active == Profile.PERSONAL && draft.widget(Indicator.ARMOR).enabled;
        assert draft.widget(Indicator.KEYS).enabled && draft.widget(Indicator.ITEMS).enabled;
        assert draft.layout().crosshair == 2 && draft.layout().keyboard == 2;
        presets.apply(HudPresets.Preset.SURVIVAL);
        assert draft.widget(Indicator.XYZ).enabled && !draft.widget(Indicator.KEYS).enabled;
        presets.undo();
        assert draft.layout() == original;
    }
}
