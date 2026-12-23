package com.doal.fabric.mixin;
import com.doal.fabric.DOALFabric;

import net.minecraft.server.MinecraftServer;
import net.minecraft.server.players.PlayerList;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(PlayerList.class)
public abstract class PlayerListMixin {
    @Inject(method = "tick", at = @At("TAIL"))
    private void doalTick(CallbackInfo ci) {
        PlayerList list = (PlayerList)(Object)this;
        DOALFabric.tick(list.getServer());
    }
}
