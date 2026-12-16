package fr.clovergames.client.mixin;

import fr.clovergames.client.Friends;
import fr.clovergames.client.ui.CloverMenu;
import fr.clovergames.client.ui.CloverScreen;
import fr.clovergames.client.ui.MenuButton;
import net.minecraft.client.gui.screens.PauseScreen;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.gui.screens.TitleScreen;
import net.minecraft.network.chat.Component;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/**
 * Menu pause et écran titre : barre de boutons en haut à droite (Compte, Amis, Garde-robe, Captures,
 * Héberger dans un monde solo), chacun ouvrant sa page du menu Clover. Minecraft 1.17 à 1.19.2.
 */
@Mixin({PauseScreen.class, TitleScreen.class})
abstract class MenuButtonMixin extends Screen {
    private MenuButtonMixin(Component title) {
        super(title);
    }

    @Inject(method = "init", at = @At("TAIL"))
    private void cloverclient$menu(CallbackInfo ci) {
        if (!Friends.menu(this)) return;
        CloverMenu.relayout(() -> {
            if (minecraft.screen == this) minecraft.setScreen(this);
        });
        // Barre en haut à droite : un bouton par page du menu, de droite à gauche.
        int x = width - CloverMenu.ENTRY_GAP;
        for (CloverMenu.Tab page : CloverMenu.nav(minecraft.getSingleplayerServer() != null, true)) {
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
    @Inject(method = "render", at = @At("TAIL"))
    private void cloverclient$accounts(CallbackInfo ci) {
        CloverMenu.drawQueued();
    }

    @Unique
    private void cloverclient$open(CloverMenu.Tab page) {
        CloverMenu.openNext(page);
        minecraft.setScreen(new CloverScreen(this, (server, port, mode, commands) -> server.publishServer(mode, commands, port), minecraft::setScreen));
    }
}
