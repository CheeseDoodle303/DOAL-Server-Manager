package com.doal.fabric;

import com.google.gson.*;
import net.fabricmc.api.DedicatedServerModInitializer;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.component.DataComponents;
import net.minecraft.world.item.enchantment.ItemEnchantments;
import net.minecraft.stats.Stats;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ItemStack;
import java.io.IOException;
import java.net.URI;
import java.net.http.*;
import java.nio.file.*;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

public final class DOALFabric implements DedicatedServerModInitializer {
    private static final String VERSION = "0.4.0-fabric";
    private static final String SESSION = UUID.randomUUID().toString();

    private static final HttpClient HTTP = HttpClient.newBuilder()
        .proxy(HttpClient.Builder.NO_PROXY)
        .version(HttpClient.Version.HTTP_1_1)
        .connectTimeout(Duration.ofSeconds(3))
        .build();

    private static final ScheduledExecutorService WORKER =
        Executors.newSingleThreadScheduledExecutor(r -> {
            Thread t = new Thread(r, "DOAL-Fabric-Bridge");
            t.setDaemon(true);
            return t;
        });

    private static final FabricInventory INVENTORY = new FabricInventory();
    private static final Map<UUID, CommandResult> RESULTS = new HashMap<>();
    private static volatile JsonObject snapshot;

    private record CommandResult(long expiresAt, boolean ok) {}
    private static volatile boolean registered;
    private static final AtomicBoolean initialized = new AtomicBoolean();
    private static String serverId;
    private static String serverName;
    private static String token;
    private static String baseUrl;
    private static long lastCapture;
    private static long nextCommandWarning;

    @Override
    public void onInitializeServer() {
        System.out.println("[DOAL Companion] Fabric live bridge loaded.");
    }

    public static void tick(MinecraftServer server) {
        if (initialized.compareAndSet(false, true)) {
            try {
                Properties config = new Properties();

                try (var reader = Files.newBufferedReader(
                    Path.of("config", "doal-companion.properties"))) {
                    config.load(reader);
                }

                serverId = config.getProperty("server-id", "");
                serverName = config.getProperty("server-name", "Minecraft");
                token = config.getProperty("token", "");
                baseUrl = config.getProperty("base-url", "");

                URI uri = URI.create(baseUrl);

                if (serverId.isBlank() || token.isBlank()
                    || !"http".equals(uri.getScheme())
                    || !"127.0.0.1".equals(uri.getHost())
                    || uri.getPort() < 1
                    || uri.getUserInfo() != null
                    || uri.getQuery() != null
                    || uri.getFragment() != null
                    || !uri.getPath().isEmpty()) {
                    throw new IllegalArgumentException("Invalid bridge configuration");
                }

                WORKER.scheduleWithFixedDelay(DOALFabric::heartbeat, 0, 5, TimeUnit.SECONDS);
                WORKER.scheduleWithFixedDelay(() -> poll(server), 1, 1, TimeUnit.SECONDS);

                System.out.println("[DOAL Companion] Bridge configured.");
            } catch (Exception e) {
                System.out.println("[DOAL Companion] Configuration required: config/doal-companion.properties");
            }
        }

        if (serverId == null || token == null || baseUrl == null) return;

        long now = System.currentTimeMillis();
        if (now - lastCapture < 2000) return;
        capture(server, now);
    }

    private static void capture(MinecraftServer server, long now) {
        lastCapture = now;
        INVENTORY.beginSnapshot();
        try {
            JsonObject data = new JsonObject();
            JsonArray players = new JsonArray();
            int inventoryBudget = 1_200_000;

            for (ServerPlayer p : server.getPlayerList().getPlayers()) {
                if (players.size() >= 500) break;

                JsonObject entry = new JsonObject();
                entry.addProperty("name", p.getPlainTextName());
                entry.addProperty("uuid", p.getUUID().toString());
                entry.addProperty("world", p.level().dimension().toString());
                entry.addProperty("dimension", p.level().dimension().toString());
                entry.addProperty("health", p.getHealth());
                entry.addProperty("food", p.getFoodData().getFoodLevel());
                entry.addProperty("level", p.experienceLevel);
                entry.addProperty("x", (int)Math.floor(p.getX()));
                entry.addProperty("y", (int)Math.floor(p.getY()));
                entry.addProperty("z", (int)Math.floor(p.getZ()));
                entry.addProperty("armor", p.getArmorValue());
                entry.addProperty("mode", p.gameMode().name());
                entry.addProperty("experienceProgress", p.experienceProgress);
                entry.addProperty("ping", Math.max(0, p.connection.latency()));
                entry.addProperty("deaths", p.getStats().getValue(Stats.CUSTOM.get(Stats.DEATHS)));
                JsonArray effects = new JsonArray();
                for (var effect : p.getActiveEffects()) {
                    if (effects.size() >= 8) break;
                    var key = effect.getEffect().unwrapKey();
                    if (key.isEmpty()) continue;
                    JsonObject value = new JsonObject();
                    value.addProperty("id", key.get().identifier().toString());
                    value.addProperty("level", effect.getAmplifier() + 1);
                    value.addProperty("ticks", effect.getDuration());
                    effects.add(value);
                }
                entry.add("effects", effects);
                if (inventoryBudget > 0) {
                    JsonArray inventory = captureInventory(p);
                    int size = inventory.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
                    if (size <= inventoryBudget) {
                        inventoryBudget -= size;
                        entry.add("inventory", inventory);
                        entry.addProperty("inventoryWritable", INVENTORY.canEdit(p));
                        entry.addProperty("enderWritable", INVENTORY.canEdit(p));
                    }
                }

                players.add(entry);
            }

            double mspt = server.getAverageTickTimeNanos() / 1000000.0;

            data.addProperty("serverId", serverId);
            data.addProperty("pluginVersion", VERSION);
            data.addProperty("playersOnline", server.getPlayerList().getPlayers().size());
            data.addProperty("mspt", Math.max(0, mspt));
            data.addProperty("tps", Math.min(20, 1000 / Math.max(50, mspt)));
            data.add("players", players);

            INVENTORY.finishSnapshot();
            snapshot = data;
        } catch (Exception e) {
            System.out.println("[DOAL Companion] Snapshot failed: " + e.getClass().getSimpleName());
        }
    }

    private static JsonArray captureInventory(ServerPlayer player) {
        JsonArray inventory = new JsonArray();
        for (int slot = 0; slot < 36; slot++) {
            ItemStack stack = player.getInventory().getItem(slot);
            if (!stack.isEmpty()) addStack(inventory, slot, stack, INVENTORY.revision(player, slot, stack));
        }
        EquipmentSlot[] equipment = {
            EquipmentSlot.FEET, EquipmentSlot.LEGS, EquipmentSlot.CHEST, EquipmentSlot.HEAD, EquipmentSlot.OFFHAND
        };
        for (int index = 0; index < equipment.length; index++) {
            addStack(inventory, 36 + index, player.getItemBySlot(equipment[index]), null);
        }
        for (int slot = 0; slot < 27; slot++) {
            ItemStack stack = player.getEnderChestInventory().getItem(slot);
            if (!stack.isEmpty()) addStack(inventory, 41 + slot, stack, INVENTORY.revision(player, 41 + slot, stack));
        }
        return inventory;
    }

    private static void addStack(JsonArray inventory, int slot, ItemStack item, String revision) {
        if (item.isEmpty()) return;
        JsonObject stack = new JsonObject();
        stack.addProperty("slot", slot);
        stack.addProperty("item", BuiltInRegistries.ITEM.getKey(item.getItem()).toString());
        stack.addProperty("amount", item.getCount());
        if (revision != null) stack.addProperty("revision", revision);
        String label = item.getHoverName().getString();
        stack.addProperty("label", label.substring(0, Math.min(label.length(), 64)));
        if (item.isDamageableItem()) {
            stack.addProperty("damage", item.getDamageValue());
            stack.addProperty("maxDamage", item.getMaxDamage());
        }
        addEnchantments(stack, "enchants", item.getEnchantments());
        addEnchantments(stack, "storedEnchants", item.get(DataComponents.STORED_ENCHANTMENTS));
        inventory.add(stack);
    }

    private static void addEnchantments(JsonObject stack, String field, ItemEnchantments source) {
        if (source == null) return;
        JsonArray values = new JsonArray();
        for (var enchantment : source.entrySet()) {
            if (values.size() >= 32) break;
            enchantment.getKey().unwrapKey().ifPresent(key ->
                values.add(key.identifier().toString() + " " + enchantment.getIntValue()));
        }
        if (!values.isEmpty()) stack.add(field, values);
    }

    private static HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create(baseUrl + path))
            .timeout(Duration.ofSeconds(3))
            .header("X-DOAL-Server", serverId)
            .header("X-DOAL-Session", SESSION)
            .header("Authorization", "Bearer " + token)
            .header("Content-Type", "application/json");
    }

    private static void post(String path, JsonObject body) throws Exception {
        var response = HTTP.send(request(path).POST(HttpRequest.BodyPublishers.ofString(body.toString())).build(),
            HttpResponse.BodyHandlers.discarding());
        if (response.statusCode() != 200) throw new IOException(path + " HTTP " + response.statusCode());
    }

    private static void heartbeat() {
        try {
            if (!registered) {
                JsonObject registration = new JsonObject();
                registration.addProperty("serverId", serverId);
                registration.addProperty("serverName", serverName);
                registration.addProperty("pluginVersion", VERSION);
                post("/v1/register", registration);
                registered = true;
                System.out.println("[DOAL Companion] Connected to DOAL.");
            }
            JsonObject current = snapshot;
            if (current != null) post("/v1/heartbeat", current);
        } catch (Exception e) {
            if (registered) System.out.println("[DOAL Companion] Disconnected. Retrying.");
            registered = false;
        }
    }

    private static void poll(MinecraftServer server) {
        if (!registered) return;
        try {
            String identity = java.net.URLEncoder.encode(serverId, java.nio.charset.StandardCharsets.UTF_8);
            var response = HTTP.send(request("/v1/commands?serverId=" + identity).GET().build(),
                HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() != 200) throw new IOException("/v1/commands HTTP " + response.statusCode());
            var commands = JsonParser.parseString(response.body()).getAsJsonObject().getAsJsonArray("commands");
            boolean refresh = false;
            for (var element : commands) {
                if (!element.isJsonObject()) continue;
                var command = element.getAsJsonObject();
                var result = server.submit(() -> execute(server, command)).get(3, TimeUnit.SECONDS);
                if (result == null) continue;
                var acknowledgement = new JsonObject();
                acknowledgement.addProperty("serverId", serverId);
                acknowledgement.addProperty("id", command.get("id").getAsString());
                acknowledgement.addProperty("ok", result.ok());
                post("/v1/ack", acknowledgement);
                refresh |= result.ok();
            }
            if (refresh) heartbeat();
        } catch (Exception error) {
            long now = System.currentTimeMillis();
            if (now >= nextCommandWarning) {
                Throwable cause = error.getCause() == null ? error : error.getCause();
                String detail = cause.getMessage();
                boolean status = detail != null && detail.matches("/v1/[a-z]+ HTTP [0-9]{3}");
                System.err.println("[DOAL Companion] Command check failed: " + (status ? detail : cause.getClass().getSimpleName()));
                nextCommandWarning = now + 30_000;
            }
        }
    }

    private static CommandResult execute(MinecraftServer server, JsonObject command) {
        long now = System.currentTimeMillis();
        RESULTS.values().removeIf(result -> result.expiresAt() <= now);
        try {
            long expiresAt = command.get("expiresAt").getAsLong();
            if (expiresAt <= now || expiresAt > now + 15_000) return null;
            UUID id = UUID.fromString(command.get("id").getAsString());
            CommandResult known = RESULTS.get(id);
            if (known != null) return known;
            if (RESULTS.size() >= 100) return new CommandResult(expiresAt, false);
            String type = command.get("type").getAsString();
            boolean ok = false;
            try {
                ok = INVENTORY.apply(server, type, command.getAsJsonObject("payload"));
            } catch (RuntimeException ignored) {
                // Reject malformed inventory actions.
            }
            CommandResult result = new CommandResult(expiresAt, ok);
            RESULTS.put(id, result);
            if (ok) capture(server, now);
            return result;
        } catch (RuntimeException ignored) {
            return null;
        }
    }
}
