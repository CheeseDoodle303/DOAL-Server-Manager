package com.doal.nativebridge;
import net.minecraftforge.common.MinecraftForge;
import net.minecraftforge.event.TickEvent;
import net.minecraft.client.Minecraft;
final class ForgeClient {
    private static final ClientCapture CAPTURE=new ClientCapture();
    static void register(){MinecraftForge.EVENT_BUS.addListener(ForgeClient::render);}
    private static void render(TickEvent.RenderTickEvent e){if(e.phase!=TickEvent.Phase.END)return;var listener=Minecraft.getInstance().getConnection();CAPTURE.render(listener!=null&&NativeMod.CHANNEL.isRemotePresent(listener.getConnection()),bytes->NativeMod.CHANNEL.sendToServer(new NativeMod.Frame(bytes)));}
}
