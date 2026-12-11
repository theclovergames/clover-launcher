package fr.clovergames.client.mixin;

import net.minecraft.client.gui.screens.PauseScreen;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

@Mixin(PauseScreen.class)
public interface PauseAccessor {
    /** Faux pour le menu pause réduit (F3 + Échap). */
    @Accessor("showPauseMenu")
    boolean cloverclient$showPauseMenu();
}
