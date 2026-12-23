package com.doal.nativebridge;

import com.google.gson.JsonObject;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.item.ItemStack;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

final class NativeInventory {
    private record Slot(UUID player, int index) {}
    private record Revision(String id, ItemStack item) {}
    private final Map<Slot, Revision> revisions = new HashMap<>();
    private final Set<Slot> visibleSlots = new HashSet<>();

    void beginSnapshot() {
        visibleSlots.clear();
    }

    String revision(ServerPlayer player, int index, ItemStack stack) {
        Slot slot = new Slot(player.getUUID(), index);
        visibleSlots.add(slot);
        Revision known = revisions.get(slot);
        if (known == null || !ItemStack.matches(known.item(), stack)) {
            known = new Revision(UUID.randomUUID().toString(), stack.copy());
            revisions.put(slot, known);
        }
        return known.id();
    }

    void finishSnapshot() {
        revisions.keySet().retainAll(visibleSlots);
    }

    boolean apply(MinecraftServer server, String type, JsonObject payload) {
        UUID id = UUID.fromString(payload.get("uuid").getAsString());
        ServerPlayer player = server.getPlayerList().getPlayer(id);
        if (player == null || !player.getGameProfile().getName().equals(payload.get("player").getAsString())
            || !canEdit(player)) return false;

        int source = index(payload, "slot");
        if (source < 0) return false;
        boolean ender = source >= 41;
        net.minecraft.world.Container storage = ender ? player.getEnderChestInventory() : player.getInventory();
        int local = ender ? source - 41 : source;
        ItemStack current = storage.getItem(local);
        Slot slot = new Slot(id, source);

        switch (type) {
            case "give_stack" -> {
                if (!current.isEmpty()) return false;
                int amount = payload.get("amount").getAsInt();
                ResourceLocation key = ResourceLocation.tryParse(payload.get("item").getAsString().toLowerCase(java.util.Locale.ROOT));
                if (key == null || amount < 1 || amount > 64) return false;
                var item = BuiltInRegistries.ITEM.getOptional(key);
                if (item.isEmpty()) return false;
                ItemStack stack = new ItemStack(item.get(), amount);
                if (stack.isEmpty() || amount > stack.getMaxStackSize()) return false;
                storage.setItem(local, stack);
            }
            case "move_stack", "remove_stack" -> {
                Revision expected = revisions.get(slot);
                if (current.isEmpty() || expected == null || !ItemStack.matches(expected.item(), current)
                    || !expected.id().equals(payload.get("revision").getAsString())) return false;
                if (type.equals("move_stack")) {
                    int dest = index(payload, "destination");
                    if (dest < 0 || dest == source || (dest >= 41) != ender) return false;
                    int localDest = ender ? dest - 41 : dest;
                    if (!storage.getItem(localDest).isEmpty()) return false;
                    storage.setItem(localDest, current.copy());
                    revisions.remove(new Slot(id, dest));
                }
                storage.setItem(local, ItemStack.EMPTY);
            }
            default -> { return false; }
        }
        revisions.remove(slot);
        storage.setChanged();
        player.inventoryMenu.broadcastChanges();
        return true;
    }

    boolean canEdit(ServerPlayer player) {
        return player.isAlive() && !player.isCreative() && !player.isSpectator() && player.containerMenu == player.inventoryMenu;
    }

    private int index(JsonObject payload, String name) {
        String value = payload.get(name).getAsString();
        if (!value.matches("(?:[0-9]|[12][0-9]|3[0-5]|4[1-9]|5[0-9]|6[0-7])")) return -1;
        return Integer.parseInt(value);
    }
}
