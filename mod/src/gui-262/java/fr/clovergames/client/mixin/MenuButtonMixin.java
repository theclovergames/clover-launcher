package fr.clovergames.client.mixin;

import fr.clovergames.client.Friends;
import fr.clovergames.client.ui.CloverMenu;
import fr.clovergames.client.ui.CloverScreen;
import fr.clovergames.client.ui.MenuButton;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.network.chat.Component;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.level.GameType;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Menu pause et écran titre : barre de boutons en haut à droite (Compte, Amis, Garde-robe, Captures,
 * Héberger dans un monde solo), chacun ouvrant sa page du menu Clover ; à l'écran titre, modèle 3D du
 * joueur à droite, la garde-robe sous lui. Minecraft 26.2 et plus : monde ouvert par `MultiplayerScope`.
 */
@Mixin({PauseScreen.class, TitleScreen.class})
abstract class MenuButtonMixin extends Screen {
    private MenuButtonMixin(Component title) {
        super(title);
    }

    @Inject(method = "init", at = @At("TAIL"))
    private void cloverclient$menu(CallbackInfo ci) {
        if (!Friends.menu(this)) return;
        // Écran titre : modèle 3D du joueur au milieu de la marge droite, garde-robe dessous.
        // Sous la barre, au-dessus de la garde-robe et du copyright (36 px) ; plus petit sur une fenêtre basse.
        int top = CloverMenu.ENTRY_SIZE + 12, margin = width / 2 - 100;
        int ah = Math.min(Math.max(40, Math.min(80, margin - 16)) * 5 / 3, height - top - 36), aw = ah * 3 / 5;
        AbstractWidget avatar = (Object) this instanceof TitleScreen && margin >= 64 && ah >= 50 ? CloverScreen.avatar(minecraft, aw, ah) : null;
        if (avatar != null) {
            int ax = width - margin / 2 - aw / 2, ay = Math.max(top, Math.min(height / 4 + 24, height - ah - 36));
            avatar.setX(ax);
            avatar.setY(ay);
            addRenderableWidget(avatar);
            // Centré sous le joueur, sans passer sous le bouton d'accessibilité du jeu (à droite des menus).
            int bw = margin >= 116 ? 84 : CloverMenu.ENTRY_SIZE;
            int bx = Math.clamp(ax + (aw - bw) / 2, width / 2 + 128, width - 4 - bw);
            addRenderableWidget(new MenuButton(bx, ay + ah + 4, bw, CloverMenu.Tab.WARDROBE, () -> cloverclient$open(CloverMenu.Tab.WARDROBE)));
        }
        CloverMenu.relayout(() -> {
            if (minecraft.gui.screen() == this) minecraft.gui.setScreen(this);
        });
        // Barre en haut à droite : un bouton par page du menu, de droite à gauche.
        int x = width - CloverMenu.ENTRY_GAP;
        for (CloverMenu.Tab page : CloverScreen.navigation(minecraft.getSingleplayerServer() != null, avatar == null)) {
            int w = CloverMenu.entryWidth(page);
            x -= w;
            MenuButton button = new MenuButton(x, CloverMenu.ENTRY_GAP, w, page, page == CloverMenu.Tab.ACCOUNT ? CloverMenu::toggleAccounts : () -> cloverclient$open(page));
            addRenderableWidget(button);
            // Menu du bouton Compte : ses clics passent avant ceux des boutons du jeu qu'il recouvre.
            if (page == CloverMenu.Tab.ACCOUNT) {
                @SuppressWarnings("unchecked")
                java.util.List<Object> children = (java.util.List<Object>) (java.util.List<?>) children();
                children.remove(button);
                children.add(0, button);
            }
            x -= CloverMenu.ENTRY_GAP;
        }
    }

    /** Menu du bouton Compte, après tout le rendu de l'écran (logo, splash, textes compris). */
    @Inject(method = "extractRenderState", at = @At("TAIL"))
    private void cloverclient$accounts(CallbackInfo ci) {
        CloverMenu.drawQueued();
    }

    @Unique
    private void cloverclient$open(CloverMenu.Tab page) {
        CloverMenu.openNext(page);
        minecraft.gui.setScreen(new CloverScreen(this, (server, port, mode, commands) -> {
            server.setDefaultGameType(mode);
            // Commandes : publishServer(scope, mode, commandes, port) en 26.2, setGuestCommandAccess en
            // 26.3 ; même axe de sources, et les noms de 26.x ne sont pas obfusqués.
            try {
                return (boolean) server.getClass().getMethod("publishServer", MinecraftServer.MultiplayerScope.class, GameType.class, boolean.class, int.class)
                        .invoke(server, MinecraftServer.MultiplayerScope.LAN, mode, commands, port);
            } catch (ReflectiveOperationException e) {
                try {
                    server.getClass().getMethod("setGuestCommandAccess", boolean.class).invoke(server, commands);
                } catch (ReflectiveOperationException ignored) {
                    // Ni l'une ni l'autre : monde ouvert sans commandes.
                }
            }
            return server.publishServer(MinecraftServer.MultiplayerScope.LAN, port);
        }, minecraft.gui::setScreen));
    }
}
