package fr.clovergames.client.ui;

import net.minecraft.client.resources.sounds.SimpleSoundInstance;
import net.minecraft.sounds.SoundEvents;

final class UiSound {
    private UiSound() {}

    static SimpleSoundInstance click() {
        return SimpleSoundInstance.forUI(SoundEvents.UI_BUTTON_CLICK, 1.0F);
    }
}
