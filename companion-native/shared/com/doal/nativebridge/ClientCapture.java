package com.doal.nativebridge;
import net.minecraft.client.Minecraft;
import net.minecraft.client.Screenshot;
import net.minecraft.client.gui.screens.ConfirmScreen;
import net.minecraft.network.chat.Component;
import org.lwjgl.glfw.GLFW;
import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.util.function.Consumer;

/** Explicit player opt-in. Only Minecraft's render target, never the desktop or microphone. */
public final class ClientCapture {
    private Object connection;
    private boolean sharing, pressed;
    private long nextFrame;
    public void render(boolean supported,Consumer<byte[]> send){
        Minecraft mc=Minecraft.getInstance();Object current=mc.getConnection();
        if(current!=connection){connection=current;sharing=false;pressed=false;nextFrame=0;}
        if(!supported||mc.player==null||mc.level==null){sharing=false;return;}
        boolean key=GLFW.glfwGetKey(mc.getWindow().getWindow(),GLFW.GLFW_KEY_F8)==GLFW.GLFW_PRESS;
        if(key&&!pressed&&mc.screen==null&&mc.isWindowActive()){
            if(sharing){sharing=false;send.accept(new byte[0]);mc.player.displayClientMessage(Component.literal("DOAL game-view sharing OFF."),false);}
            else{mc.setScreen(new ConfirmScreen(confirmed->{sharing=confirmed&&mc.getConnection()==current;mc.setScreen(null);},Component.literal("Share your Minecraft game view?"),Component.literal("Your server administrator can view frames from your game while the HUD is hidden. No desktop or audio is captured. Press F8 again to stop. Sharing ends when you disconnect.")));}
        }
        pressed=key;
        long now=System.currentTimeMillis();
        // No chat/menu screens or HUD (F1 is a second deliberate player action). No sharing without focus.
        if(!sharing||mc.screen!=null||!mc.options.hideGui||!mc.isWindowActive()||now<nextFrame)return;
        nextFrame=now+1200;
        try(var image=Screenshot.takeScreenshot(mc.getMainRenderTarget())){
            int w=Math.min(320,image.getWidth()),h=Math.max(1,(int)(w*(double)image.getHeight()/image.getWidth()));h=Math.min(h,240);
            BufferedImage rgb=new BufferedImage(w,h,BufferedImage.TYPE_INT_RGB);
            for(int y=0;y<h;y++)for(int x=0;x<w;x++){
                int abgr=image.getPixelRGBA(x*image.getWidth()/w,y*image.getHeight()/h);
                rgb.setRGB(x,y,((abgr&255)<<16)|(abgr&0xff00)|((abgr>>>16)&255));
            }
            ByteArrayOutputStream out=new ByteArrayOutputStream();ImageIO.write(rgb,"jpg",out);byte[] bytes=out.toByteArray();if(bytes.length<=28000)send.accept(bytes);
        }catch(Exception e){sharing=false;mc.player.displayClientMessage(Component.literal("DOAL game-view sharing stopped: capture failed."),false);}
    }
}
