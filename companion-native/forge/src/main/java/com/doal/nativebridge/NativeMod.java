package com.doal.nativebridge;
import net.minecraftforge.fml.common.Mod;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.TickEvent;
import net.minecraftforge.event.server.ServerStartedEvent;
import net.minecraftforge.event.server.ServerStoppingEvent;
import net.minecraftforge.api.distmarker.Dist;
import net.minecraftforge.fml.DistExecutor;
import net.minecraftforge.network.*;
import net.minecraftforge.network.simple.SimpleChannel;
import net.minecraft.resources.ResourceLocation;
import java.util.Optional;

@Mod("doal_companion")
public final class NativeMod {
    static final SimpleChannel CHANNEL=NetworkRegistry.newSimpleChannel(new ResourceLocation("doal_companion","pov"),()->"1",NativeMod::compatible,NativeMod::compatible);
    private static boolean compatible(String v){return "1".equals(v)||NetworkRegistry.ABSENT.equals(v)||NetworkRegistry.ACCEPTVANILLA.equals(v);}
    private NativeBridge bridge;
    record Frame(byte[] bytes){}
    public NativeMod(){
        CHANNEL.registerMessage(0,Frame.class,(f,b)->b.writeByteArray(f.bytes()),b->new Frame(b.readByteArray(28000)),(f,s)->{var c=s.get();var p=c.getSender();if(p!=null)c.enqueueWork(()->{if(bridge!=null)bridge.receiveFrame(p,f.bytes());});c.setPacketHandled(true);},Optional.of(NetworkDirection.PLAY_TO_SERVER));
        MinecraftForge.EVENT_BUS.addListener(this::start);MinecraftForge.EVENT_BUS.addListener(this::stop);MinecraftForge.EVENT_BUS.addListener(this::tick);
        DistExecutor.unsafeRunWhenOn(Dist.CLIENT,()->ForgeClient::register);
    }
    private void start(ServerStartedEvent e){if(!e.getServer().isDedicatedServer())return;try{bridge=new NativeBridge(e.getServer(),"1.0.0-forge");}catch(Exception x){System.out.println("[DOAL] Configure Companion in DOAL first.");}}
    private void stop(ServerStoppingEvent e){if(bridge!=null){bridge.close();bridge=null;}}
    private void tick(TickEvent.ServerTickEvent e){if(bridge!=null&&e.phase==TickEvent.Phase.END)bridge.tick(e.getServer().getAverageTickTime());}
}
