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
        System.out.println("Clover 26.4 : rotation, ancrages, zoom, rendez-vous, clics, usure, profils et migration vérifiés.");
    }
}
