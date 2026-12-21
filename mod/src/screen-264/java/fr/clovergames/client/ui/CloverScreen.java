package fr.clovergames.client.ui;

import com.mojang.blaze3d.platform.InputConstants;
import fr.clovergames.client.CloverClient;
import fr.clovergames.client.Friends;
import java.util.List;
import net.minecraft.client.Minecraft;
import net.minecraft.client.gui.components.AbstractWidget;
import java.util.function.Consumer;
import net.minecraft.client.gui.Font;
import net.minecraft.client.gui.GuiGraphicsExtractor;
import net.minecraft.client.gui.GuiPipeline;
import net.minecraft.client.gui.screens.Screen;
import net.minecraft.client.input.CharacterEvent;
import net.minecraft.client.input.KeyEvent;
import net.minecraft.client.input.MouseButtonEvent;
import net.minecraft.network.chat.Component;
import net.minecraft.network.chat.FontDescription;
import net.minecraft.network.chat.Style;
import net.minecraft.resources.Identifier;

/** Écran du menu Clover, Minecraft 26.4 : rendu par `extractRenderState`. */
public final class CloverScreen extends Screen {
    private final CloverMenu menu;
    private FittingRoom fitting;

    public static AbstractWidget avatar(Minecraft game, int width, int height) {
        return new Avatar(game, width, height);
    }

    public static List<CloverMenu.Tab> navigation(boolean solo, boolean wardrobe) {
        return CloverMenu.nav(solo, wardrobe);
    }
    /** Saisie de texte demandée au jeu : avec SDL (26.4), sans elle aucun caractère n'arrive. */
    private boolean typing;

    public CloverScreen(Screen parent, Friends.Publish publish, Consumer<Screen> show) {
        super(Component.literal("Clover"));
        menu = new CloverMenu(parent, publish, show);
        menu.location = () -> {
            Minecraft game = Minecraft.getInstance();
            if (game.level == null || game.player == null || GameControls.settings().privateHud() || game.showOnlyReducedInfo()) return null;
            var pos = game.player.blockPosition();
            return new Meeting(HudData.dimension(game), pos.getX(), pos.getY(), pos.getZ(), System.currentTimeMillis());
        };
        menu.follow = point -> {
            GameControls.settings().widget(Indicator.MEETING).enabled = true;
            GameControls.DATA.meeting = point;
        };
        menu.copyPicture = PhotoClipboard::copy;
    }

    @Override
    public void onClose() {
        menu.close();
    }

    @Override
    public void extractRenderState(GuiGraphicsExtractor graphics) {
        // Le rendu du jeu, même sans widget : d'autres mods s'y accrochent pour suivre l'écran
        // ouvert, et prennent sinon les clics.
        super.extractRenderState(graphics);
        if (menu.fittingRoom()) {
            if (fitting == null) fitting = new FittingRoom(this::onClose);
            fitting.render(graphics, width, height);
        } else {
            fitting = null;
            menu.render(canvas(graphics, font), width, height, graphics.mouseX(), graphics.mouseY());
        }
        boolean input = fitting != null ? fitting.searching : menu.typing();
        if (input != typing) {
            typing = input;
            minecraft.onTextInputFocusChange(this, typing);
        }
    }

    @Override
    public void removed() {
        if (typing) minecraft.onTextInputFocusChange(this, typing = false);
        super.removed();
    }

    @Override
    public boolean mouseClicked(MouseButtonEvent event, boolean doubleClick) {
        if (fitting != null) return fitting.click(event, doubleClick);
        return menu.click(event.x(), event.y(), mouse(event.button()));
    }

    @Override
    public boolean mouseDragged(MouseButtonEvent event, double dx, double dy) {
        return fitting != null && fitting.drag(event, dx, dy);
    }

    @Override
    public boolean mouseReleased(MouseButtonEvent event) {
        return fitting != null && fitting.release(event);
    }

    /** Bouton lu par le menu, 0 gauche et 1 droit (GLFW) : 26.3 passe à SDL, où le gauche vaut 1. */
    private static int mouse(int button) {
        if (button == InputConstants.MOUSE_BUTTON_LEFT) return 0;
        if (button == InputConstants.MOUSE_BUTTON_RIGHT) return 1;
        return -1;
    }

    @Override
    public boolean charTyped(CharacterEvent event) {
        if (fitting != null) return fitting.type(event.codepoint());
        return menu.type(new String(Character.toChars(event.codepoint())));
    }

    @Override
    public boolean keyPressed(KeyEvent event) {
        if (fitting != null) return fitting.key(event.key()) || super.keyPressed(event);
        return menu.key(glfw(event.key())) || super.keyPressed(event);
    }

    /** Touches lues par le menu, en codes GLFW : 26.3 passe à SDL, aux codes différents. */
    private static int glfw(int key) {
        if (key == InputConstants.KEY_RETURN) return 257;
        if (key == InputConstants.KEY_NUMPADENTER) return 335;
        if (key == InputConstants.KEY_BACKSPACE) return 259;
        if (key == InputConstants.KEY_RIGHT) return 262;
        if (key == InputConstants.KEY_LEFT) return 263;
        return key;
    }

    @Override
    public boolean mouseScrolled(double x, double y, double scrollX, double scrollY) {
        if (fitting != null) return fitting.scroll(scrollY);
        return menu.scroll(scrollY);
    }

    /** Toile de dessin sur l'API de rendu de cette version. */
    static Canvas canvas(GuiGraphicsExtractor graphics, Font font) {
        return canvas(graphics, font, false);
    }

    private static final Style BODY = Style.EMPTY.withFont(new FontDescription.Resource(Identifier.tryParse("cloverclient:body")));
    private static final Style HEADING = Style.EMPTY.withFont(new FontDescription.Resource(Identifier.tryParse("cloverclient:heading")));
    private static final Identifier SURFACE = Identifier.tryParse("cloverclient:hud_surface");
    private static final Identifier OUTLINE = Identifier.tryParse("cloverclient:hud_outline");

    /** Seuls les contrôles du menu changent de police. La mesure du HUD suit la police du jeu. */
    static Canvas canvas(GuiGraphicsExtractor graphics, Font font, boolean menu) {
        return new Canvas() {
            private Component label(String text) {
                return text.startsWith("§l") ? Component.literal(text.substring(2)).withStyle(HEADING)
                        : Component.literal(text).withStyle(BODY);
            }

            @Override
            public void scaled(String label, int x, int y, int color, float scale, boolean shadow) {
                graphics.pose().pushMatrix().translate(x, y).scale(scale);
                text(label, 0, 0, color, shadow);
                graphics.pose().popMatrix();
            }

            @Override
            public void fill(int x0, int y0, int x1, int y1, int argb) {
                graphics.fill(x0, y0, x1, y1, argb);
            }

            @Override
            public void surface(int x, int y, int w, int h, int color, int edge) {
                if (!CloverClient.RESOURCES) {
                    Canvas.super.surface(x, y, w, h, color, edge);
                    return;
                }
                graphics.blitSprite(GuiPipeline.TEXTURED, SURFACE, x, y, w, h, color);
                if (edge != 0) graphics.blitSprite(GuiPipeline.TEXTURED, OUTLINE, x, y, w, h, edge);
            }

            @Override
            public void text(String text, int x, int y, int argb, boolean shadow) {
                if (menu && CloverClient.RESOURCES) graphics.text(font, label(text), x, y, argb, false);
                else graphics.text(font, text, x, y, argb, shadow);
            }

            @Override
            public int width(String text) {
                return menu && CloverClient.RESOURCES ? font.width(label(text)) : font.width(text);
            }

            /** Couche au-dessus de tout ce qui précède, texte compris (rendu différé depuis 1.21.6). */
            @Override
            public void above(Runnable draw) {
                graphics.nextStratum();
                draw.run();
            }

            @Override
            public void image(Pixels pixels, int x, int y, int w, int h) {
                Blit.draw(graphics, pixels, x, y, w, h);
            }
        };
    }
}
