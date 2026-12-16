package fr.clovergames.client.ui;

import fr.clovergames.client.Accounts;
import fr.clovergames.client.Wardrobe;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.components.AbstractWidget;
import net.minecraft.client.gui.narration.NarrationElementOutput;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.texture.Base64TextureProvider2d;
import net.minecraft.client.resources.DefaultPlayerSkin;
import net.minecraft.core.ClientAsset;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.Identifier;
import net.minecraft.world.entity.EntityTypes;
import net.minecraft.world.entity.player.PlayerModelType;
import net.minecraft.world.entity.player.PlayerSkin;
import org.joml.Quaternionf;
import org.joml.Vector3f;

/** Portrait natif, sans entité dans le monde. Seule la tête peut se pencher. */
final class Avatar extends AbstractWidget {
    private static final Texture BODY = new Texture("body"), CAPE = new Texture("cape");
    private static final Texture TRIAL_BODY = new Texture("trial_body"), TRIAL_CAPE = new Texture("trial_cape");
    private final Minecraft game;
    private UUID account;
    private CompletableFuture<Optional<PlayerSkin>> profile;
    private Wardrobe.Skin trial;
    private Wardrobe.Cape trialCape;
    private boolean changeCape, dragging;
    private float yaw = 15, head, pitch;
    private long previous;
    boolean ready;

    Avatar(Minecraft game, int width, int height) {
        super(0, 0, width, height, Component.literal("Personnage"));
        this.game = game;
        reload();
    }

    private void reload() {
        Wardrobe.requestLook();
        account = game.getUser().getProfileId();
        profile = game.getSkinManager().get(game.getGameProfile());
        preview(null, null, false);
        face(15);
    }

    void preview(Wardrobe.Skin skin, Wardrobe.Cape cape, boolean changeCape) {
        this.trial = skin;
        this.trialCape = cape;
        this.changeCape = changeCape;
    }

    void face(float angle) {
        yaw = angle;
        head = pitch = 0;
    }

    private PlayerSkin appearance() {
        Wardrobe.Skin skin = trial != null ? trial : Wardrobe.look();
        Optional<PlayerSkin> fetched = profile.isCompletedExceptionally() ? null : profile.getNow(null);
        if (skin == null && fetched == null) return null;
        PlayerSkin base = fetched == null || fetched.isEmpty() ? DefaultPlayerSkin.get(account) : fetched.get();
        ClientAsset.Texture body = base.body();
        PlayerModelType model = base.model();
        if (skin != null) {
            Pixels pixels = Pixels.skin(skin.id, skin.texture, skin.slim);
            if (pixels.ready()) {
                body = (trial != null ? TRIAL_BODY : BODY).load(skin.texture);
                model = skin.slim ? PlayerModelType.SLIM : PlayerModelType.WIDE;
            } else if (trial != null || !pixels.failed()) return null;
        }
        ClientAsset.Texture cape = base.cape();
        if (changeCape || Wardrobe.loaded() && Wardrobe.capeError() == null) {
            Wardrobe.Cape selected = changeCape ? trialCape : cape(Wardrobe.cape());
            if (selected == null) cape = null;
            else if (selected.texture != null) {
                Pixels pixels = Pixels.cape(selected.id, selected.texture);
                if (pixels.ready()) cape = (changeCape ? TRIAL_CAPE : CAPE).load(selected.texture);
                else if (changeCape || !pixels.failed()) return null;
            } else if (changeCape) return null;
        }
        return new PlayerSkin(body, cape, null, model, false);
    }

    static Wardrobe.Cape cape(String id) {
        if (id != null && !id.isEmpty()) for (Wardrobe.Cape item : Wardrobe.capes()) if (item.id.equals(id)) return item;
        return null;
    }

    @Override
    protected void extractWidgetRenderState(GuiGraphicsExtractor graphics) {
        if (!account.equals(game.getUser().getProfileId())) reload();
        PlayerSkin skin = Accounts.changing() ? null : appearance();
        ready = skin != null;
        int x = getX(), y = getY();
        if (!ready) {
            int cx = x + width / 2, cy = y + height / 2, r = Math.max(3, height / 10);
            graphics.fill(cx - r, cy - r * 3, cx + r, cy - r, Ui.ROOT);
            graphics.fill(cx - r * 2, cy - r + 1, cx + r * 2, cy + r * 2, Ui.ROOT);
            if (profile.isCompletedExceptionally()) graphics.text(game.font, "Réessayer", cx - game.font.width("Réessayer") / 2, cy + r * 2 + 3, Ui.PAPER, true);
            return;
        }
        boolean animate = GameControls.settings().animate && !dragging;
        long now = System.nanoTime();
        float blend = (float) (1 - Math.exp(-(now - previous) / 85_000_000d));
        previous = now;
        float target = animate ? Rotation.head(yaw, graphics.mouseX() - x - width * .5) : 0;
        float tilt = animate && Math.abs(yaw) < 85 ? Math.clamp((graphics.mouseY() - y - height * .16f) * .22f, -12, 16) : 0;
        head += (target - head) * blend;
        pitch += (tilt - pitch) * blend;

        AvatarRenderState state = new AvatarRenderState();
        state.entityType = EntityTypes.PLAYER;
        state.boundingBoxHeight = 1.8f;
        state.boundingBoxWidth = .6f;
        state.eyeHeight = 1.62f;
        state.skin = skin;
        state.showCape = skin.cape() != null;
        state.bodyRot = 180 + yaw;
        state.yRot = head;
        state.xRot = pitch;
        state.ageInTicks = animate ? (now / 1_000_000L % 3_600_000L) / 50f : 0;
        float scale = Math.min(height * .45f, width * .77f);
        graphics.entity(state, scale, new Vector3f(0, 1, 0), new Quaternionf().rotationZ((float) Math.PI),
                new Quaternionf(), x, y, x + width, y + height);
    }

    @Override
    public void onClick(MouseButtonEvent event, boolean twice) {
        if (profile.isCompletedExceptionally()) reload();
        if (twice) face(0);
        dragging = true;
    }

    @Override
    protected void onDrag(MouseButtonEvent event, double dx, double dy) {
        yaw = Rotation.drag(yaw, dx);
    }

    @Override
    public void onRelease(MouseButtonEvent event) {
        dragging = false;
    }

    @Override
    protected void updateWidgetNarration(NarrationElementOutput output) {
        defaultButtonNarrationText(output);
    }

    /** Quatre emplacements réutilisés, y compris après un changement de compte. */
    private static final class Texture {
        private final ClientAsset.ResourceTexture asset;
        private String last;

        Texture(String name) {
            Identifier id = Identifier.fromNamespaceAndPath("cloverclient", "portrait/" + name);
            asset = new ClientAsset.ResourceTexture(id, id);
        }

        ClientAsset.Texture load(String data) {
            if (!data.equals(last)) {
                Minecraft.getInstance().getTextureManager().registerProvider(asset.texturePath(),
                        new Base64TextureProvider2d(data.substring(data.indexOf(',') + 1)));
                last = data;
            }
            return asset;
        }
    }
}
