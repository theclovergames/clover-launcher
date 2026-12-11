package fr.clovergames.client;

import java.lang.reflect.Constructor;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Modifier;
import java.lang.reflect.ParameterizedType;
import java.lang.reflect.Type;
import java.net.Proxy;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.User;

/**
 * Change le compte de la partie sans relancer le jeu : nouvel utilisateur et, selon la version,
 * ce qui en dépend (services du compte, clés du chat signé, signalements, joueurs masqués, profil).
 * Les champs du jeu sont repérés par leur type : leurs noms diffèrent en production. Tout est
 * préparé avant d'écrire quoi que ce soit, pour ne jamais laisser une session à moitié changée.
 */
final class Session {
    private Session() {}

    /** Sur le thread du jeu. `token` : jeton Minecraft du compte, tenu par le launcher. */
    static void use(Minecraft minecraft, String name, UUID uuid, String token) throws Exception {
        List<Runnable> writes = new ArrayList<>();
        Object user = user(minecraft.getUser(), name, uuid, token);
        Field userField = field(Minecraft.class, User.class);
        if (userField == null) throw new IllegalStateException("utilisateur introuvable");
        writes.add(set(userField, minecraft, user));

        Class<?> apiType = optional("com.mojang.authlib.minecraft.UserApiService");
        Field apiField = apiType == null ? null : field(Minecraft.class, apiType);
        if (apiField != null) {
            Object api = api(minecraft, token);
            writes.add(set(apiField, minecraft, api));
            for (Field field : Minecraft.class.getDeclaredFields()) {
                if (Modifier.isStatic(field.getModifiers())) continue;
                Class<?> type = field.getType();
                // Clés du chat signé (1.19.3+ : `create`, 1.19.2 : constructeur).
                Method create = staticReturning(type, apiType, User.class, Path.class);
                Constructor<?> keys = constructor(type, apiType, UUID.class, Path.class);
                Path dir = FabricLoader.getInstance().getGameDir();
                if (create != null) writes.add(set(field, minecraft, create.invoke(null, api, user, dir)));
                else if (keys != null) writes.add(set(field, minecraft, keys.newInstance(api, uuid, dir)));
                // Signalements : même environnement, service du nouveau compte.
                Method report = staticReturning(type, null, apiType);
                if (report != null) {
                    field.setAccessible(true);
                    Object old = field.get(minecraft);
                    Field environment = old == null ? null : field(type, report.getParameterTypes()[0]);
                    if (environment != null) writes.add(set(field, minecraft, report.invoke(null, environment.get(old), api)));
                }
                // Joueurs masqués (jusqu'à 26.2 : 26.3 y ajoute les amis Mojang, laissés tels quels).
                Constructor<?> social = constructor(type, Minecraft.class, apiType);
                if (social != null) writes.add(set(field, minecraft, social.newInstance(minecraft, api)));
                // Propriétés du compte (multijoueur, chat autorisés), lues en arrière-plan comme au lancement.
                if (future(field, "UserApiService$UserProperties")) writes.add(set(field, minecraft, CompletableFuture.supplyAsync(() -> properties(apiType, api))));
            }
        }
        // Profil du compte (skin, capes), demandé au service de session comme au lancement (1.20.2+).
        for (Field field : Minecraft.class.getDeclaredFields()) {
            if (!future(field, "ProfileResult")) continue;
            Object sessions = sessionService(minecraft);
            Method fetch = sessions == null ? null : sessions.getClass().getMethod("fetchProfile", UUID.class, boolean.class);
            writes.add(set(field, minecraft, CompletableFuture.supplyAsync(() -> {
                try {
                    return fetch == null ? null : fetch.invoke(sessions, uuid, true);
                } catch (ReflectiveOperationException e) {
                    return null;
                }
            })));
        }
        for (Runnable write : writes) write.run();
    }

    /** Utilisateur de la version : constructeur le plus long, rempli selon les types de ses paramètres. */
    private static Object user(Object old, String name, UUID uuid, String token) throws Exception {
        Constructor<?> constructor = null;
        for (Constructor<?> candidate : User.class.getConstructors()) {
            if (constructor == null || candidate.getParameterCount() > constructor.getParameterCount()) constructor = candidate;
        }
        Class<?>[] types = constructor.getParameterTypes();
        Object[] args = new Object[types.length];
        for (int i = 0; i < types.length; i++) {
            Class<?> type = types[i];
            // (pseudo, uuid, jeton, …) : l'uuid est une chaîne sans tirets jusqu'à 1.20.1.
            if (type == String.class) args[i] = i == 0 ? name : i == 1 ? uuid.toString().replace("-", "") : i == 2 ? token : "msa";
            else if (type == UUID.class) args[i] = uuid;
            else if (type == Optional.class) args[i] = Optional.empty();
            else if (type.isEnum()) args[i] = kind(old, type);
        }
        return constructor.newInstance(args);
    }

    /** Type de compte (Microsoft) de l'utilisateur actuel, le même pour le nouveau. */
    private static Object kind(Object old, Class<?> type) throws IllegalAccessException {
        Field field = field(old.getClass(), type);
        Object value = field == null ? null : field.get(old);
        return value != null ? value : type.getEnumConstants()[type.getEnumConstants().length - 1];
    }

    /** Service du compte : par la découverte des services (26.3+), sinon par Yggdrasil. */
    private static Object api(Minecraft minecraft, String token) throws Exception {
        Field proxyField = field(Minecraft.class, Proxy.class);
        Proxy proxy = proxyField == null ? Proxy.NO_PROXY : (Proxy) proxyField.get(minecraft);
        Class<?> discovery = optional("com.mojang.authlib.services.MinecraftServicesDiscoveryService");
        Object service;
        if (discovery != null) {
            service = discovery.getMethod("create", Proxy.class, boolean.class).invoke(null, proxy, false);
        } else {
            Class<?> yggdrasil = Class.forName("com.mojang.authlib.yggdrasil.YggdrasilAuthenticationService");
            Field existing = field(Minecraft.class, yggdrasil);
            service = existing != null ? existing.get(minecraft) : yggdrasil.getConstructor(Proxy.class).newInstance(proxy);
            discovery = yggdrasil;
        }
        return discovery.getMethod("createUserApiService", String.class).invoke(service, token);
    }

    private static Object properties(Class<?> apiType, Object api) {
        try {
            return apiType.getMethod("fetchProperties").invoke(api);
        } catch (ReflectiveOperationException e) {
            try {
                return apiType.getField("OFFLINE_PROPERTIES").get(null);
            } catch (ReflectiveOperationException ignored) {
                return null;
            }
        }
    }

    /** Service de session du jeu : champ du jeu (jusqu'à 1.21.5) ou de ses services (1.21.9+). */
    private static Object sessionService(Minecraft minecraft) throws IllegalAccessException {
        Class<?> type = optional("com.mojang.authlib.minecraft.MinecraftSessionService");
        if (type == null) return null;
        for (Field field : Minecraft.class.getDeclaredFields()) {
            if (Modifier.isStatic(field.getModifiers()) || field.getType().isPrimitive()) continue;
            field.setAccessible(true);
            Object value = field.get(minecraft);
            if (type.isInstance(value)) return value;
            if (value == null || !value.getClass().getName().startsWith("net.minecraft")) continue;
            Field inner = field(value.getClass(), type);
            if (inner != null && inner.get(value) != null) return inner.get(value);
        }
        return null;
    }

    private static boolean future(Field field, String result) {
        if (field.getType() != CompletableFuture.class || !(field.getGenericType() instanceof ParameterizedType)) return false;
        Type argument = ((ParameterizedType) field.getGenericType()).getActualTypeArguments()[0];
        return argument instanceof Class && ((Class<?>) argument).getName().endsWith(result);
    }

    /** Premier champ d'instance de `owner` dont le type est exactement `type`, rendu accessible. */
    private static Field field(Class<?> owner, Class<?> type) {
        for (Field field : owner.getDeclaredFields()) {
            if (!Modifier.isStatic(field.getModifiers()) && field.getType() == type) {
                field.setAccessible(true);
                return field;
            }
        }
        return null;
    }

    /** Méthode statique de `type` qui renvoie `type` ; paramètres exacts, `null` pour « n'importe lequel ». */
    private static Method staticReturning(Class<?> type, Class<?>... params) {
        if (type.isPrimitive() || type.isArray() || !type.getName().startsWith("net.minecraft")) return null;
        Method[] methods;
        try {
            methods = type.getDeclaredMethods();
        } catch (LinkageError e) {
            // Signature qui cite une classe absente de ce côté (serveur seul) : pas celle cherchée.
            return null;
        }
        for (Method method : methods) {
            if (!Modifier.isStatic(method.getModifiers()) || method.getReturnType() != type || method.getParameterCount() != params.length) continue;
            Class<?>[] actual = method.getParameterTypes();
            boolean match = true;
            for (int i = 0; i < params.length; i++) match &= params[i] == null ? !actual[i].isPrimitive() : actual[i] == params[i];
            if (match) {
                method.setAccessible(true);
                return method;
            }
        }
        return null;
    }

    private static Constructor<?> constructor(Class<?> type, Class<?>... params) {
        if (type.isPrimitive() || type.isArray() || !type.getName().startsWith("net.minecraft")) return null;
        try {
            Constructor<?> constructor = type.getDeclaredConstructor(params);
            constructor.setAccessible(true);
            return constructor;
        } catch (NoSuchMethodException | LinkageError e) {
            return null;
        }
    }

    /** Écriture différée d'un champ, final compris. */
    private static Runnable set(Field field, Object owner, Object value) {
        field.setAccessible(true);
        return () -> {
            try {
                field.set(owner, value);
            } catch (IllegalAccessException e) {
                throw new IllegalStateException(e);
            }
        };
    }

    private static Class<?> optional(String name) {
        try {
            return Class.forName(name);
        } catch (ClassNotFoundException e) {
            return null;
        }
    }
}
