package fr.clovergames.client.ui;

import com.mojang.blaze3d.platform.NativeImage;
import java.awt.Graphics2D;
import java.awt.RenderingHints;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.File;
import java.lang.reflect.Constructor;
import java.util.Base64;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.Supplier;
import javax.imageio.ImageIO;
import net.minecraft.client.renderer.texture.DynamicTexture;

/**
 * Image décodée hors du thread du jeu et gardée en cache : skin vu de face, dessiné en rectangles
 * comme le reste de l'interface, ou capture d'écran à la définition de l'écran, envoyée une fois au
 * GPU en texture (`Blit`, propre à chaque version).
 */
final class Pixels {
    private static final ExecutorService DECODE = Executors.newSingleThreadExecutor(task -> {
        Thread thread = new Thread(task, "Clover images");
        thread.setDaemon(true);
        return thread;
    });
    private static final Map<String, Pixels> CACHE = cache(96);
    /** Captures en texture : quelques grandes, le GPU les garde jusqu'à leur sortie du cache. */
    private static final Map<String, Pixels> PICTURES = cache(48);

    private interface Decode {
        int[] run() throws Exception;
    }

    final int width, height;
    private volatile int[] argb;
    /** Capture décodée, en attente de son envoi au GPU. */
    private volatile NativeImage image;
    private volatile boolean failed;
    /** Texture de la version (identifiant), créée au premier dessin sur le thread du rendu. */
    Object texture;
    /** Libère la texture quand l'image sort du cache. */
    Runnable release;

    private Pixels(int width, int height) {
        this.width = width;
        this.height = height;
    }

    boolean ready() {
        return argb != null || image != null || texture != null;
    }

    boolean failed() {
        return failed;
    }

    /**
     * Capture `file` recadrée au centre et réduite en douceur à `width` × `height` pixels réels,
     * couleurs intactes : pour une texture.
     */
    static Pixels picture(File file, int width, int height) {
        return load(PICTURES, file.getPath() + "|" + file.lastModified() + "|" + width + "x" + height, width, height, () -> smooth(ImageIO.read(file), width, height));
    }

    /**
     * Texture de la capture décodée, une fois, sur le thread du rendu ; `null` si la version la
     * refuse (l'image passe alors en échec). Le constructeur est cherché par types : il prend un nom
     * en plus de l'image depuis 1.21.5.
     */
    DynamicTexture upload() {
        NativeImage decoded = image;
        image = null;
        try {
            for (Constructor<?> constructor : DynamicTexture.class.getConstructors()) {
                Class<?>[] types = constructor.getParameterTypes();
                if (types.length == 1 && types[0] == NativeImage.class) return (DynamicTexture) constructor.newInstance(decoded);
                if (types.length == 2 && types[1] == NativeImage.class && types[0] == Supplier.class) return (DynamicTexture) constructor.newInstance((Supplier<String>) () -> "Clover picture", decoded);
                if (types.length == 2 && types[1] == NativeImage.class && types[0] == String.class) return (DynamicTexture) constructor.newInstance("Clover picture", decoded);
            }
        } catch (ReflectiveOperationException | RuntimeException e) {
            System.out.println("[cloverclient] texture refusée : " + e);
        }
        decoded.close();
        failed = true;
        return null;
    }

    /** Skin (`data:image/png;base64,…`) vu de face, calques compris : 16 × 32. */
    static Pixels skin(String id, String texture, boolean slim) {
        return load(CACHE, "skin|" + id + "|" + texture.hashCode() + "|" + slim, 16, 32, () -> {
            String base64 = texture.substring(texture.indexOf(',') + 1);
            return front(ImageIO.read(new ByteArrayInputStream(Base64.getDecoder().decode(base64))), slim);
        });
    }

    /** Tête d'un joueur (visage et chapeau) par minotar, comme au launcher : 8 × 8. */
    static Pixels head(String name) {
        return load(CACHE, "head|" + name.toLowerCase(java.util.Locale.ROOT), 8, 8, () -> {
            java.net.URLConnection connection = new java.net.URL("https://minotar.net/helm/" + java.net.URLEncoder.encode(name, "UTF-8") + "/8.png").openConnection();
            connection.setConnectTimeout(5000);
            connection.setReadTimeout(5000);
            BufferedImage image;
            try (java.io.InputStream in = connection.getInputStream()) {
                image = ImageIO.read(in);
            }
            if (image == null || image.getWidth() != 8 || image.getHeight() != 8) throw new java.io.IOException("tête illisible");
            return image.getRGB(0, 0, 8, 8, null, 0, 8);
        });
    }

    /** Face avant d'une cape (`data:image/png;base64,…`), comme au launcher : 10 × 16 à partir de 1,1. */
    static Pixels cape(String id, String texture) {
        return load(CACHE, "cape|" + id + "|" + texture.hashCode(), 10, 16, () -> {
            BufferedImage image = ImageIO.read(new ByteArrayInputStream(Base64.getDecoder().decode(texture.substring(texture.indexOf(',') + 1))));
            int unit = Math.max(1, image.getWidth() / 64);
            int[] out = new int[10 * 16];
            for (int y = 0; y < 16; y++) {
                for (int x = 0; x < 10; x++) out[y * 10 + x] = image.getRGB((1 + x) * unit, (1 + y) * unit) | 0xFF000000;
            }
            return out;
        });
    }

    /** Personnage vu de dos, calques compris, sa cape (`null` : sans) par-dessus : 16 × 32. */
    static Pixels back(String id, String texture, boolean slim, String cape) {
        String key = "back|" + id + "|" + texture.hashCode() + "|" + slim + "|" + (cape == null ? "" : cape.hashCode());
        return load(CACHE, key, 16, 32, () -> {
            int[] out = back(decode(texture), slim);
            if (cape == null) return out;
            BufferedImage image = decode(cape);
            int unit = Math.max(1, image.getWidth() / 64);
            for (int y = 0; y < 16; y++) {
                for (int x = 0; x < 10; x++) {
                    int p = image.getRGB((1 + x) * unit, (1 + y) * unit);
                    if (p >>> 24 != 0) out[(8 + y) * 16 + 3 + x] = p | 0xFF000000;
                }
            }
            return out;
        });
    }

    private static BufferedImage decode(String texture) throws java.io.IOException {
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(Base64.getDecoder().decode(texture.substring(texture.indexOf(',') + 1))));
        if (image == null) throw new java.io.IOException("texture illisible");
        return image;
    }

    /** Cache LRU de `size` images ; celle qui sort libère sa texture (appel depuis le rendu). */
    private static Map<String, Pixels> cache(int size) {
        return new LinkedHashMap<String, Pixels>(16, 0.75f, true) {
            @Override
            protected boolean removeEldestEntry(Map.Entry<String, Pixels> eldest) {
                if (size() <= size) return false;
                Pixels old = eldest.getValue();
                if (old.release != null) old.release.run();
                NativeImage unsent = old.image;
                old.image = null;
                if (unsent != null) unsent.close();
                return true;
            }
        };
    }

    private static Pixels load(Map<String, Pixels> cache, String key, int width, int height, Decode decode) {
        synchronized (cache) {
            Pixels found = cache.get(key);
            if (found != null) return found;
            Pixels pixels = new Pixels(width, height);
            cache.put(key, pixels);
            DECODE.execute(() -> {
                try {
                    int[] argb = decode.run();
                    // Capture : décodée ici en image native, le thread du rendu n'a plus qu'à l'envoyer.
                    if (cache == PICTURES) pixels.image = NativeImage.read(new ByteArrayInputStream(png(argb, width, height)));
                    else pixels.argb = argb;
                } catch (Exception | LinkageError e) {
                    System.out.println("[cloverclient] image illisible : " + e);
                    pixels.failed = true;
                }
            });
            return pixels;
        }
    }

    /** `scale` px par pixel ; une suite de pixels identiques d'une ligne fait un seul rectangle. */
    void draw(Canvas c, int x, int y, int scale) {
        int[] px = argb;
        if (px == null) return;
        for (int row = 0; row < height; row++) {
            int start = row * width;
            for (int col = 0; col < width; ) {
                int color = px[start + col], end = col + 1;
                while (end < width && px[start + end] == color) end++;
                if (color >>> 24 != 0) c.fill(x + col * scale, y + row * scale, x + end * scale, y + (row + 1) * scale, color);
                col = end;
            }
        }
    }

    private static byte[] png(int[] argb, int width, int height) throws java.io.IOException {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_ARGB);
        for (int i = 0; i < argb.length; i++) argb[i] |= 0xFF000000;
        image.setRGB(0, 0, width, height, argb, 0, width);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        ImageIO.write(image, "png", out);
        return out.toByteArray();
    }

    /** Recadre au rapport `width` : `height`, puis réduit par moitiés successives (sans crénelage). */
    static int[] smooth(BufferedImage image, int width, int height) {
        int iw = image.getWidth(), ih = image.getHeight(), cw = iw, ch = ih;
        if ((long) iw * height > (long) ih * width) cw = (int) ((long) ih * width / height);
        else ch = (int) ((long) iw * height / width);
        BufferedImage current = image.getSubimage((iw - cw) / 2, (ih - ch) / 2, cw, ch);
        while (current.getWidth() / 2 >= width && current.getHeight() / 2 >= height) current = scale(current, current.getWidth() / 2, current.getHeight() / 2);
        current = scale(current, width, height);
        return current.getRGB(0, 0, width, height, null, 0, width);
    }

    private static BufferedImage scale(BufferedImage source, int width, int height) {
        BufferedImage out = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        Graphics2D g = out.createGraphics();
        try {
            g.setRenderingHint(RenderingHints.KEY_INTERPOLATION, RenderingHints.VALUE_INTERPOLATION_BILINEAR);
            g.drawImage(source, 0, 0, width, height, null);
        } finally {
            g.dispose();
        }
        return out;
    }

    /** Face avant d'un skin 64×64 (ou 64×32 d'avant la 1.8, bras et jambe gauches en miroir). */
    static int[] front(BufferedImage skin, boolean slim) {
        int[] out = new int[16 * 32];
        int unit = Math.max(1, skin.getWidth() / 64), arm = slim ? 3 : 4;
        boolean legacy = skin.getHeight() * 2 == skin.getWidth();
        part(skin, unit, out, 4, 0, 8, 8, 8, 8, false, false);
        part(skin, unit, out, 4, 0, 40, 8, 8, 8, false, true);
        part(skin, unit, out, 4, 8, 20, 20, 8, 12, false, false);
        part(skin, unit, out, 4 - arm, 8, 44, 20, arm, 12, false, false);
        part(skin, unit, out, 4, 20, 4, 20, 4, 12, false, false);
        if (legacy) {
            part(skin, unit, out, 12, 8, 44, 20, arm, 12, true, false);
            part(skin, unit, out, 8, 20, 4, 20, 4, 12, true, false);
            return out;
        }
        part(skin, unit, out, 4, 8, 20, 36, 8, 12, false, true);
        part(skin, unit, out, 4 - arm, 8, 44, 36, arm, 12, false, true);
        part(skin, unit, out, 4, 20, 4, 36, 4, 12, false, true);
        part(skin, unit, out, 12, 8, 36, 52, arm, 12, false, false);
        part(skin, unit, out, 12, 8, 52, 52, arm, 12, false, true);
        part(skin, unit, out, 8, 20, 20, 52, 4, 12, false, false);
        part(skin, unit, out, 8, 20, 4, 52, 4, 12, false, true);
        return out;
    }

    /** Face arrière d'un skin, même cadre que `front` : le bras droit passe à droite. */
    static int[] back(BufferedImage skin, boolean slim) {
        int[] out = new int[16 * 32];
        int unit = Math.max(1, skin.getWidth() / 64), arm = slim ? 3 : 4;
        boolean legacy = skin.getHeight() * 2 == skin.getWidth();
        part(skin, unit, out, 4, 0, 24, 8, 8, 8, false, false);
        part(skin, unit, out, 4, 0, 56, 8, 8, 8, false, true);
        part(skin, unit, out, 4, 8, 32, 20, 8, 12, false, false);
        part(skin, unit, out, 12, 8, 48 + arm, 20, arm, 12, false, false);
        part(skin, unit, out, 8, 20, 12, 20, 4, 12, false, false);
        if (legacy) {
            part(skin, unit, out, 4 - arm, 8, 48 + arm, 20, arm, 12, true, false);
            part(skin, unit, out, 4, 20, 12, 20, 4, 12, true, false);
            return out;
        }
        part(skin, unit, out, 4, 8, 32, 36, 8, 12, false, true);
        part(skin, unit, out, 12, 8, 48 + arm, 36, arm, 12, false, true);
        part(skin, unit, out, 8, 20, 12, 36, 4, 12, false, true);
        part(skin, unit, out, 4 - arm, 8, 40 + arm, 52, arm, 12, false, false);
        part(skin, unit, out, 4 - arm, 8, 56 + arm, 52, arm, 12, false, true);
        part(skin, unit, out, 4, 20, 28, 52, 4, 12, false, false);
        part(skin, unit, out, 4, 20, 12, 52, 4, 12, false, true);
        return out;
    }

    /** Copie la zone (sx, sy, w, h) du skin en (dx, dy) ; un calque ne couvre que ses pixels visibles. */
    private static void part(BufferedImage skin, int unit, int[] out, int dx, int dy, int sx, int sy, int w, int h, boolean mirror, boolean layer) {
        for (int y = 0; y < h; y++) {
            for (int x = 0; x < w; x++) {
                int p = skin.getRGB((sx + (mirror ? w - 1 - x : x)) * unit, (sy + y) * unit);
                if (layer && p >>> 24 < 0x80) continue;
                out[(dy + y) * 16 + dx + x] = p >>> 24 == 0 && !layer ? 0xFF000000 : p | 0xFF000000;
            }
        }
    }
}
