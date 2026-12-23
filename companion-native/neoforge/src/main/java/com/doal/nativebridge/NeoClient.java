package com.doal.nativebridge;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.client.event.RenderFrameEvent;
import net.neoforged.neoforge.network.PacketDistributor;
import net.minecraft.client.Minecraft;
final class NeoClient {
    private static final ClientCapture CAPTURE=new ClientCapture();
    static void register(){NeoForge.EVENT_BUS.addListener(NeoClient::render);}
    private static void render(RenderFrameEvent.Post e){var listener=Minecraft.getInstance().getConnection();CAPTURE.render(listener!=null&&listener.hasChannel(NativeMod.Frame.TYPE.id()),bytes->PacketDistributor.sendToServer(new NativeMod.Frame(bytes)));}
}
