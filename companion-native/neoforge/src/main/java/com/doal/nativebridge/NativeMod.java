package com.doal.nativebridge;
import net.neoforged.fml.common.Mod;
import net.neoforged.fml.loading.FMLEnvironment;
import net.neoforged.api.distmarker.Dist;
import net.neoforged.bus.api.IEventBus;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.tick.ServerTickEvent;
import net.neoforged.neoforge.event.server.ServerStartedEvent;
import net.neoforged.neoforge.event.server.ServerStoppingEvent;
import net.neoforged.neoforge.network.event.RegisterPayloadHandlersEvent;
import net.minecraft.network.RegistryFriendlyByteBuf;
import net.minecraft.network.codec.StreamCodec;
import net.minecraft.network.protocol.common.custom.CustomPacketPayload;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;

@Mod("doal_companion")
public final class NativeMod {
    private NativeBridge bridge;
    record Frame(byte[] bytes) implements CustomPacketPayload {
        static final Type<Frame> TYPE=new Type<>(ResourceLocation.fromNamespaceAndPath("doal_companion","pov"));
        static final StreamCodec<RegistryFriendlyByteBuf,Frame> CODEC=new StreamCodec<>(){public Frame decode(RegistryFriendlyByteBuf b){return new Frame(b.readByteArray(28000));}public void encode(RegistryFriendlyByteBuf b,Frame f){b.writeByteArray(f.bytes());}};
        public Type<Frame> type(){return TYPE;}
    }
    public NativeMod(IEventBus bus){bus.addListener(this::register);NeoForge.EVENT_BUS.addListener(this::start);NeoForge.EVENT_BUS.addListener(this::stop);NeoForge.EVENT_BUS.addListener(this::tick);if(FMLEnvironment.dist==Dist.CLIENT)NeoClient.register();}
    private void register(RegisterPayloadHandlersEvent event){event.registrar("1").optional().playToServer(Frame.TYPE,Frame.CODEC,(f,c)->{if(c.player() instanceof ServerPlayer p)c.enqueueWork(()->{if(bridge!=null)bridge.receiveFrame(p,f.bytes());});});}
    private void start(ServerStartedEvent e){if(!e.getServer().isDedicatedServer())return;try{bridge=new NativeBridge(e.getServer(),"1.0.0-neoforge");}catch(Exception x){System.out.println("[DOAL] Configure Companion in DOAL first.");}}
    private void stop(ServerStoppingEvent e){if(bridge!=null){bridge.close();bridge=null;}}
    private void tick(ServerTickEvent.Post e){if(bridge!=null)bridge.tick(e.getServer().getAverageTickTimeNanos()/1000000.0);}
}
