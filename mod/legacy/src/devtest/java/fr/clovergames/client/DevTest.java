package fr.clovergames.client;

import net.minecraft.client.MinecraftClient;
import net.minecraft.client.option.KeyBinding;
import net.minecraft.client.util.ScreenshotUtils;

/**
 * Seulement avec `-PdevTest` (jamais dans le JAR publié) : une fois sur un serveur, affiche la
 * tablist, enregistre une capture dans `run/screenshots/` et ferme le jeu.
 */
final class DevTest {
    private DevTest() {}

    static void start() {
        Thread thread = new Thread(() -> {
            MinecraftClient client = MinecraftClient.getInstance();
            try {
                while (client.world == null) Thread.sleep(500);
                Thread.sleep(8000);
                client.execute(() -> {
                    KeyBinding.setKeyPressed(client.options.playerListKey.getCode(), true);
                    return null;
                }).get();
                Thread.sleep(2000);
                client.execute(() -> {
                    ScreenshotUtils.saveScreenshot(client.runDirectory, "cloverclient-devtest.png", client.width, client.height, client.getFramebuffer());
                    return null;
                }).get();
                System.out.println("[cloverclient] devtest capture enregistrée");
            } catch (Exception e) {
                System.out.println("[cloverclient] devtest en échec : " + e);
            }
            client.scheduleStop();
        }, "Clover devtest");
        thread.setDaemon(true);
        thread.start();
    }
}
