package com.doal.companion;

import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.bukkit.Bukkit;
import org.bukkit.GameMode;
import org.bukkit.OfflinePlayer;
import org.bukkit.World;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.event.player.PlayerQuitEvent;
import org.bukkit.plugin.java.JavaPlugin;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

public final class DOALCompanionPlugin extends JavaPlugin implements Listener {

    private final String session = UUID.randomUUID().toString();
    private final java.util.Map<String, JsonObject> results = new java.util.HashMap<>();
    private volatile JsonObject snapshot = new JsonObject();
    private String version;

    private final java.util.Set<UUID> sharing = new java.util.HashSet<>();
    private volatile java.awt.image.BufferedImage povImage;
    private HttpClient http;

    private void capturePOV() {
        povImage = null;
        Player player = Bukkit.getOnlinePlayers().stream().filter(p -> sharing.contains(p.getUniqueId())).findFirst().orElse(null);
        if (player == null) return;
        var eye = player.getEyeLocation();
        var world = player.getWorld();
        var forward = eye.getDirection().normalize();
        var right = forward.clone().crossProduct(new org.bukkit.util.Vector(0,1,0));
        if (right.lengthSquared() < 0.00001) right = new org.bukkit.util.Vector(1,0,0);
        right.normalize();
        var up = right.clone().crossProduct(forward).normalize();
        var image = new java.awt.image.BufferedImage(64, 36, java.awt.image.BufferedImage.TYPE_INT_RGB);
        for (int y=0; y<36; y++) for (int x=0; x<64; x++) {
            var direction = forward.clone().add(right.clone().multiply((x-31.5)/32)).add(up.clone().multiply((17.5-y)/32)).normalize();
            int rgb = 0x87aacc;
            for (int step=1; step<=32; step++) {
                var pos = eye.clone().add(direction.clone().multiply(step * 0.5));
                if (pos.getBlockY() < world.getMinHeight() || pos.getBlockY() >= world.getMaxHeight() || !world.isChunkLoaded(pos.getBlockX() >> 4, pos.getBlockZ() >> 4)) break;
                var block = pos.getBlock();
                if (!block.getType().isSolid()) continue;
                String material = block.getType().name();
                int color = material.contains("GRASS") || material.contains("LEAVES") ? 0x65934b : material.contains("DIRT") || material.contains("WOOD") || material.contains("LOG") ? 0x876449 : material.contains("SAND") ? 0xd6c48a : 0x999999;
                double shade = 1.0 - step / 64.0;
                rgb = ((int)(((color >> 16)&255)*shade)<<16) | ((int)(((color >> 8)&255)*shade)<<8) | (int)((color&255)*shade);
                break;
            }
            image.setRGB(x,y,rgb);
        }
        povImage = image;
    }

    private void sendPOV() {
        var image = povImage;
        if (image == null) return;
        try {
            var bytes = new java.io.ByteArrayOutputStream();
            javax.imageio.ImageIO.write(image, "jpeg", bytes);
            var body = new JsonObject();
            body.addProperty("serverId", serverId);
            body.addProperty("image", "data:image/jpeg;base64," + java.util.Base64.getEncoder().encodeToString(bytes.toByteArray()));
            post("/v1/pov/frame", body);
        } catch (Exception ignored) { }
    }

    private ScheduledExecutorService worker;

    private String baseUrl;
    private String token;
    private String serverId;
    private String serverName;

    private final AtomicBoolean registered = new AtomicBoolean(false);

    @Override
    public void onEnable() {
        saveDefaultConfig();

        serverId = getConfig().getString("server-id", "");
        serverName = getConfig().getString("server-name", "Minecraft Server");
        baseUrl = getConfig().getString("connection.base-url", "");
        token = getConfig().getString("connection.token", "");

        if (!validConfiguration()) {
            getLogger().severe("Invalid Companion configuration. Plugin disabled.");
            getLogger().severe("Configure server-id, base-url and token in config.yml.");
            getServer().getPluginManager().disablePlugin(this);
            return;
        }

        http = HttpClient.newBuilder()
            .proxy(HttpClient.Builder.NO_PROXY)
            .connectTimeout(Duration.ofSeconds(3))
            .build();

        worker = Executors.newSingleThreadScheduledExecutor(r -> {
            Thread thread = new Thread(r, "DOAL-Companion-Worker");
            thread.setDaemon(true);
            return thread;
        });

        getServer().getPluginManager().registerEvents(this, this);

        long heartbeatSeconds = Math.min(10, Math.max(
            2,
            getConfig().getLong("settings.heartbeat-seconds", 5)
        ));

        long pollTicks = Math.min(100, Math.max(
            20,
            getConfig().getLong("settings.poll-interval-ticks", 30)
        ));

        version = getDescription().getVersion();
        Bukkit.getScheduler().runTaskTimer(this, this::captureSnapshot, 0L, 40L);
        worker.scheduleWithFixedDelay(
            this::heartbeatSafely,
            0,
            heartbeatSeconds,
            TimeUnit.SECONDS
        );

        worker.scheduleWithFixedDelay(
            this::pollSafely,
            1000,
            pollTicks * 50,
            TimeUnit.MILLISECONDS
        );

        java.util.Objects.requireNonNull(getCommand("doalpov")).setExecutor((sender, command, label, args) -> {
            if (!(sender instanceof Player p)) return false;
            if (sharing.remove(p.getUniqueId())) { povImage = null; p.sendMessage("DOAL terrain sharing stopped."); }
            else { sharing.add(p.getUniqueId()); p.sendMessage("DOAL terrain sharing enabled. Your server administrator may view your reconstructed POV. Run /doalpov again to stop."); }
            return true;
        });
        Bukkit.getScheduler().runTaskTimer(this, this::capturePOV, 20L, 40L);
        worker.scheduleWithFixedDelay(this::sendPOV, 2, 2, TimeUnit.SECONDS);
        getLogger().info("DOAL Companion enabled.");
    }

    @Override
    public void onDisable() {
        sharing.clear();
        povImage = null;
        if (worker != null) {
            worker.shutdownNow();
        }
        getLogger().info("DOAL Companion disabled.");
    }

    private boolean validConfiguration() {
        if (serverId.isBlank() || serverId.equals("CHANGE-ME")) return false;
        if (token.isBlank() || token.equals("CHANGE-ME")) return false;

        try {
            URI uri = URI.create(baseUrl);
            String host = uri.getHost();

            return "http".equalsIgnoreCase(uri.getScheme())
                && ("127.0.0.1".equals(host) || "localhost".equalsIgnoreCase(host))
                && uri.getPort() > 0
                && uri.getPort() <= 65535;
        } catch (Exception ignored) {
            return false;
        }
    }

    private HttpRequest.Builder request(String endpoint) {
        return HttpRequest.newBuilder()
            .uri(URI.create(baseUrl + endpoint))
            .timeout(Duration.ofSeconds(5))
            .header("X-DOAL-Server", serverId)
            .header("X-DOAL-Session", session)
            .header("Authorization", "Bearer " + token)
            .header("Content-Type", "application/json");
    }

    private JsonObject post(String endpoint, JsonObject body) throws Exception {
        HttpRequest request = request(endpoint)
            .POST(HttpRequest.BodyPublishers.ofString(body.toString()))
            .build();

        HttpResponse<String> response = http.send(
            request,
            HttpResponse.BodyHandlers.ofString()
        );

        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException(
                "Bridge returned HTTP " + response.statusCode()
            );
        }

        return JsonParser.parseString(response.body()).getAsJsonObject();
    }

    private JsonObject get(String endpoint) throws Exception {
        HttpRequest request = request(endpoint)
            .GET()
            .build();

        HttpResponse<String> response = http.send(
            request,
            HttpResponse.BodyHandlers.ofString()
        );

        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException(
                "Bridge returned HTTP " + response.statusCode()
            );
        }

        return JsonParser.parseString(response.body()).getAsJsonObject();
    }

    private void heartbeatSafely() {
        try {
            if (!registered.get()) {
                JsonObject registration = new JsonObject();
                registration.addProperty("serverId", serverId);
                registration.addProperty("serverName", serverName);
                registration.addProperty("pluginVersion", version);

                post("/v1/register", registration);
                registered.set(true);
            }

            JsonObject heartbeat = snapshot.deepCopy();
            heartbeat.addProperty("serverId", serverId);
            heartbeat.addProperty("pluginVersion", version);
            post("/v1/heartbeat", heartbeat);

        } catch (Exception exception) {
            if (registered.getAndSet(false)) getLogger().warning("Companion disconnected. Retrying automatically.");
        }
    }

    private void pollSafely() {
        try {
            if (!registered.get()) return;
            JsonObject response = get(
                "/v1/commands?serverId=" +
                java.net.URLEncoder.encode(serverId, java.nio.charset.StandardCharsets.UTF_8)
            );

            if (!response.has("commands") || !response.get("commands").isJsonArray()) {
                return;
            }

            JsonArray commands = response.getAsJsonArray("commands");

            for (JsonElement element : commands) {
                if (!element.isJsonObject()) continue;

                JsonObject command = element.getAsJsonObject();
                String type = string(command, "type", "");
                JsonObject payload = command.has("payload") &&
                    command.get("payload").isJsonObject()
                    ? command.getAsJsonObject("payload")
                    : new JsonObject();

                String id = command.get("id").getAsString();
                long expires = command.get("expiresAt").getAsLong();
                JsonObject result = Bukkit.getScheduler().callSyncMethod(this, () -> {
                    long now = System.currentTimeMillis();
                    results.values().removeIf(r -> r.get("expiresAt").getAsLong() < now);
                    if (now >= expires) return null;
                    return results.computeIfAbsent(id, key -> {
                        JsonObject ack = new JsonObject();
                        ack.addProperty("serverId", serverId);
                        ack.addProperty("id", key);
                        ack.addProperty("expiresAt", expires);
                        ack.addProperty("ok", executeCommand(type, payload));
                        return ack;
                    });
                }).get(6, TimeUnit.SECONDS);
                if (result != null) post("/v1/ack", result);
            }

        } catch (Exception exception) {
            registered.set(false);
        }
    }

    private boolean executeCommand(String type, JsonObject payload) {
        try {
            switch (type.toLowerCase(Locale.ROOT)) {
                case "broadcast" -> {
                    String message = string(payload, "message", "");
                    if (message.isBlank()) return false;
                    Bukkit.broadcastMessage("§8[§bDOAL§8] §f" + message);
                }

                case "kick" -> {
                    Player player = findPlayer(payload);
                    if (player == null) return false;
                    player.kickPlayer(string(payload, "reason", "Removed by server staff."));
                }

                case "op", "deop", "whitelist_add", "whitelist_remove" -> {
                    String name = string(payload, "player", "");
                    if (name.isBlank()) return false;

                    OfflinePlayer player = Bukkit.getOfflinePlayer(name);

                    switch (type.toLowerCase(Locale.ROOT)) {
                        case "op" -> player.setOp(true);
                        case "deop" -> player.setOp(false);
                        case "whitelist_add" -> player.setWhitelisted(true);
                        case "whitelist_remove" -> player.setWhitelisted(false);
                    }
                }

                case "heal" -> {
                    Player player = findPlayer(payload);
                    if (player == null) return false;
                    player.setHealth(player.getMaxHealth());
                    player.setFireTicks(0);
                }

                case "feed" -> {
                    Player player = findPlayer(payload);
                    if (player == null) return false;
                    player.setFoodLevel(20);
                    player.setSaturation(20);
                }

                case "set_gamemode" -> {
                    Player player = findPlayer(payload);
                    String mode = string(payload, "gamemode", "").toUpperCase(Locale.ROOT);

                    if (player == null) return false;

                    try {
                        player.setGameMode(GameMode.valueOf(mode));
                    } catch (IllegalArgumentException ignored) {
                        return false;
                    }
                }

                case "teleport_to_player" -> {
                    Player player = findPlayer(payload);
                    String targetName = string(payload, "target", "");
                    Player target = Bukkit.getPlayerExact(targetName);

                    return player != null && target != null && player.teleport(target.getLocation());
                }

                case "move_stack", "remove_stack", "give_stack", "experience", "follow_player" -> {
                    Player player = findPlayer(payload);
                    if (player == null || !player.getUniqueId().toString().equals(string(payload,"uuid",""))) return false;
                    if (type.equals("experience")) {
                        int levels = payload.get("amount").getAsInt();
                        if (levels < 1 || levels > 100) return false;
                        player.giveExpLevels(levels);
                        return true;
                    }
                    if (type.equals("follow_player")) {
                        Player target = Bukkit.getPlayerExact(string(payload,"target",""));
                        if (target == null || target.equals(player) || player.getGameMode()!=GameMode.SPECTATOR) return false;
                        player.setSpectatorTarget(target);
                        return target.equals(player.getSpectatorTarget());
                    }
                    int slot = payload.get("slot").getAsInt();
                    if (slot < 0 || slot > 67 || (slot >= 36 && slot < 41) || player.isDead() || player.getGameMode()==GameMode.CREATIVE || player.getGameMode()==GameMode.SPECTATOR) return false;
                    boolean ender = slot >= 41;
                    org.bukkit.inventory.Inventory inv = ender ? player.getEnderChest() : player.getInventory();
                    int local = ender ? slot - 41 : slot;
                    if (type.equals("give_stack")) {
                        var material = org.bukkit.Material.matchMaterial(string(payload,"item",""));
                        int amount = payload.get("amount").getAsInt();
                        if (material==null || !material.isItem() || material.isAir() || amount<1 || amount>material.getMaxStackSize() || inv.getItem(local)!=null) return false;
                        inv.setItem(local,new org.bukkit.inventory.ItemStack(material,amount));
                        return true;
                    }
                    var item = inv.getItem(local);
                    var expected = revisions.get(player.getUniqueId()+":"+slot);
                    if (item==null || expected==null || !expected.item().equals(item) || !expected.id().equals(string(payload,"revision",""))) return false;
                    if (type.equals("move_stack")) {
                        int destination = payload.get("destination").getAsInt();
                        if (destination<0 || destination>67 || (destination>=36 && destination<41) || destination==slot || (destination>=41)!=ender) return false;
                        int localDest = ender ? destination - 41 : destination;
                        if (inv.getItem(localDest)!=null) return false;
                        inv.setItem(localDest,item.clone());
                        revisions.remove(player.getUniqueId()+":"+destination);
                    }
                    inv.setItem(local,null);
                    revisions.remove(player.getUniqueId()+":"+slot);
                }
                case "save_all" -> {
                    Bukkit.savePlayers();
                    for (World world : Bukkit.getWorlds()) {
                        world.save();
                    }
                }

                case "list_players" -> sendPlayerSnapshot();

                default -> { return false; }
            }
            return true;
        } catch (Exception exception) {
            return false;
        }
    }

    private Player findPlayer(JsonObject payload) {
        String name = string(payload, "player", "");
        return name.isBlank() ? null : Bukkit.getPlayerExact(name);
    }

    private String string(JsonObject object, String key, String fallback) {
        if (!object.has(key) || object.get(key).isJsonNull()) return fallback;
        try {
            return object.get(key).getAsString();
        } catch (Exception ignored) {
            return fallback;
        }
    }

    private void sendEvent(String type, Player player) {
        if (worker == null || worker.isShutdown()) return;

        JsonObject event = new JsonObject();
        event.addProperty("serverId", serverId);
        event.addProperty("type", type);
        event.addProperty("timestamp", System.currentTimeMillis());
        event.addProperty("playerName", player.getName());
        event.addProperty("playerUuid", player.getUniqueId().toString());
        worker.execute(() -> {
            try {
                post("/v1/events", event);
            } catch (Exception exception) {
                getLogger().warning("Could not send player event: " + exception.getMessage());
            }
        });
    }

    private record Revision(String id, org.bukkit.inventory.ItemStack item) {}
    private final java.util.Map<String,Revision> revisions = new java.util.HashMap<>();

    private void captureSnapshot() {
        var current = new java.util.HashSet<String>();
        int remaining = 1200000;
        JsonObject event = new JsonObject();
        event.addProperty("serverId", serverId);
        event.addProperty("type", "players_snapshot");
        event.addProperty("timestamp", System.currentTimeMillis());

        JsonArray players = new JsonArray();

        for (Player player : Bukkit.getOnlinePlayers()) {
            if (players.size() >= 500) break;
            JsonObject entry = new JsonObject();
            entry.addProperty("name", player.getName());
            entry.addProperty("uuid", player.getUniqueId().toString());
            entry.addProperty("world", player.getWorld().getName());
            entry.addProperty("health", player.getHealth());
            entry.addProperty("food", player.getFoodLevel());
            var location = player.getLocation();
            entry.addProperty("x",location.getBlockX());
            entry.addProperty("y",location.getBlockY());
            entry.addProperty("z",location.getBlockZ());
            entry.addProperty("level",player.getLevel());
            entry.addProperty("experienceProgress",player.getExp());
            entry.addProperty("ping",player.getPing());
            entry.addProperty("deaths",player.getStatistic(org.bukkit.Statistic.DEATHS));
            JsonArray effects = new JsonArray();
            for (var effect : player.getActivePotionEffects()) {
                if (effects.size() >= 8) break;
                JsonObject value = new JsonObject();
                value.addProperty("id", effect.getType().getKey().toString());
                value.addProperty("level", effect.getAmplifier() + 1);
                value.addProperty("ticks", effect.getDuration());
                effects.add(value);
            }
            entry.add("effects", effects);
            entry.addProperty("armor",player.getAttribute(org.bukkit.attribute.Attribute.GENERIC_ARMOR).getValue());
            entry.addProperty("mode",player.getGameMode().name());
            entry.addProperty("dimension",player.getWorld().getEnvironment().name());
            JsonArray inventory = new JsonArray();
            int slot = 0;
            for (var contents : new org.bukkit.inventory.ItemStack[][] {player.getInventory().getContents(),player.getEnderChest().getContents()}) {
                for (var item : contents) {
                if (item != null && !item.getType().isAir()) {
                    JsonObject stack = new JsonObject();
                    stack.addProperty("slot", slot);
                    stack.addProperty("item", item.getType().name());
                    stack.addProperty("amount", item.getAmount());
                    if (slot<36 || (slot>=41 && slot<=67)) {
                        String key=player.getUniqueId()+":"+slot;
                        current.add(key);
                        var revision = revisions.get(key);
                        if (revision==null || !revision.item().equals(item)) {
                            revision=new Revision(UUID.randomUUID().toString(),item.clone());
                            revisions.put(key,revision);
                        }
                        stack.addProperty("revision",revision.id());
                    }
                    if (item.getType().getMaxDurability() > 0) {
                        stack.addProperty("maxDamage", item.getType().getMaxDurability());
                    }
                    if (item.hasItemMeta()) {
                        var meta=item.getItemMeta();
                        if (meta.hasDisplayName()) {
                            String label=meta.getDisplayName();
                            stack.addProperty("label",label.substring(0,Math.min(label.length(),64)));
                        }
                        if (meta instanceof org.bukkit.inventory.meta.Damageable damaged && item.getType().getMaxDurability() > 0) {
                            stack.addProperty("damage", damaged.getDamage());
                        }
                        writeEnchantments(stack, "enchants", meta.getEnchants());
                        if (meta instanceof org.bukkit.inventory.meta.EnchantmentStorageMeta book) {
                            writeEnchantments(stack, "storedEnchants", book.getStoredEnchants());
                        }
                    }
                    inventory.add(stack);
                }
                slot++;
            }
            }
            int size=inventory.toString().getBytes(java.nio.charset.StandardCharsets.UTF_8).length;
            if (remaining>=size) {
                entry.add("inventory", inventory);
                entry.addProperty("inventoryWritable", true);
                entry.addProperty("enderWritable", true);
                remaining-=size;
            } else entry.addProperty("inventoryOmitted",true);
            players.add(entry);
        }

        revisions.keySet().retainAll(current);
        event.add("players", players);
        event.addProperty("playersOnline", Bukkit.getOnlinePlayers().size());
        event.addProperty("tps", Math.min(20, Bukkit.getTPS()[0]));
        event.addProperty("mspt", Bukkit.getAverageTickTime());
        snapshot = event;
    }

    private void writeEnchantments(JsonObject stack, String field, java.util.Map<org.bukkit.enchantments.Enchantment, Integer> source) {
        if (source.isEmpty()) return;
        JsonArray values = new JsonArray();
        source.forEach((enchantment, level) -> {
            if (values.size() < 32) values.add(enchantment.getKey().toString() + " " + level);
        });
        stack.add(field, values);
    }

    private void sendPlayerSnapshot() {
        captureSnapshot();
        JsonObject event = snapshot;

        worker.execute(() -> {
            try {
                post("/v1/events", event);
            } catch (Exception exception) {
                getLogger().warning("Could not send player snapshot: " + exception.getMessage());
            }
        });
    }

    @EventHandler
    public void onPlayerJoin(PlayerJoinEvent event) {
        sendEvent("player_join", event.getPlayer());
    }

    @EventHandler
    public void onPlayerQuit(PlayerQuitEvent event) {
        sendEvent("player_leave", event.getPlayer());
    }
}
