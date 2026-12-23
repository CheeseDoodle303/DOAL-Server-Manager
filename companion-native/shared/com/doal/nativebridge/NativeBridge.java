package com.doal.nativebridge;

import com.google.gson.*;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.world.level.GameType;
import net.minecraft.stats.Stats;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.file.*;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;

/** Shared main-thread adapter for the two explicitly supported Minecraft targets. */
public final class NativeBridge implements AutoCloseable {
    private final MinecraftServer server;
    private final String version, session=UUID.randomUUID().toString();
    private final String id,name,token,base;
    private final HttpClient http=HttpClient.newBuilder().proxy(HttpClient.Builder.NO_PROXY).connectTimeout(Duration.ofSeconds(3)).build();
    private final ScheduledExecutorService worker=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"DOAL-native-bridge");t.setDaemon(true);return t;});
    private final NativeInventory inventory=new NativeInventory();
    private record Result(long expires,boolean ok){}
    private record Frame(String player,String uuid,byte[] bytes,long time){}
    private final Map<UUID,Result> results=new HashMap<>();
    private final Map<UUID,Long> lastFrame=new HashMap<>();
    private final ConcurrentMap<UUID,Frame> frames=new ConcurrentHashMap<>();
    private volatile JsonObject snapshot;
    private JsonObject delivered;
    private long lastCapture;
    private boolean registered;
    public NativeBridge(MinecraftServer server,String version) throws Exception {
        this.server=server;this.version=version;
        Properties p=new Properties();try(var reader=Files.newBufferedReader(Path.of("config","doal-companion.properties"))){p.load(reader);}
        id=p.getProperty("server-id","");name=p.getProperty("server-name","Minecraft");token=p.getProperty("token","");base=p.getProperty("base-url","");
        URI u=URI.create(base);if(id.isBlank()||id.length()>128||!token.matches("[a-f0-9]{64}")||!"http".equals(u.getScheme())||!"127.0.0.1".equals(u.getHost())||u.getPort()<1||u.getRawUserInfo()!=null||u.getRawQuery()!=null||u.getRawFragment()!=null||!u.getPath().isEmpty())throw new IllegalArgumentException("Invalid local bridge configuration");
        worker.scheduleWithFixedDelay(this::exchange,0,1,TimeUnit.SECONDS);
    }
    public void tick(double mspt){
        long now=System.currentTimeMillis();if(now-lastCapture<2000)return;lastCapture=now;
        try{
            var online=server.getPlayerList().getPlayers();var liveIds=new HashSet<UUID>();var players=new JsonArray();inventory.beginSnapshot();int budget=1_000_000;
            for(ServerPlayer p:online){liveIds.add(p.getUUID());if(players.size()>=500)continue;
                JsonObject e=new JsonObject();e.addProperty("name",p.getGameProfile().getName());e.addProperty("uuid",p.getUUID().toString());String dim=p.level().dimension().location().toString();e.addProperty("world",dim);e.addProperty("dimension",dim);
                e.addProperty("health",p.getHealth());e.addProperty("food",p.getFoodData().getFoodLevel());e.addProperty("level",p.experienceLevel);e.addProperty("experienceProgress",p.experienceProgress);e.addProperty("armor",p.getArmorValue());e.addProperty("mode",p.gameMode.getGameModeForPlayer().getName());e.addProperty("deaths",p.getStats().getValue(Stats.CUSTOM.get(Stats.DEATHS)));
                e.addProperty("x",(int)Math.floor(p.getX()));e.addProperty("y",(int)Math.floor(p.getY()));e.addProperty("z",(int)Math.floor(p.getZ()));
                if(budget>0){JsonArray stacks=new JsonArray();for(int n=0;n<36;n++){ItemStack item=p.getInventory().getItem(n);if(!item.isEmpty())add(stacks,n,item,inventory.revision(p,n,item));}
                    EquipmentSlot[] equipment={EquipmentSlot.FEET,EquipmentSlot.LEGS,EquipmentSlot.CHEST,EquipmentSlot.HEAD,EquipmentSlot.OFFHAND};for(int n=0;n<equipment.length;n++)add(stacks,36+n,p.getItemBySlot(equipment[n]),null);
                    for(int n=0;n<27;n++){ItemStack item=p.getEnderChestInventory().getItem(n);if(!item.isEmpty())add(stacks,41+n,item,inventory.revision(p,41+n,item));}
                    int length=stacks.toString().getBytes(StandardCharsets.UTF_8).length;if(length<=budget){budget-=length;e.add("inventory",stacks);e.addProperty("inventoryWritable",inventory.canEdit(p));e.addProperty("enderWritable",inventory.canEdit(p));}}
                players.add(e);
            }
            inventory.finishSnapshot();lastFrame.keySet().retainAll(liveIds);frames.keySet().retainAll(liveIds);
            JsonObject j=body();j.addProperty("pluginVersion",version);j.addProperty("playersOnline",online.size());if(Double.isFinite(mspt)&&mspt>=0){j.addProperty("mspt",mspt);j.addProperty("tps",Math.min(20,1000/Math.max(50,mspt)));}j.add("players",players);snapshot=j;
        }catch(RuntimeException e){System.err.println("[DOAL] Snapshot rejected: "+e.getClass().getSimpleName());}
    }
    private void add(JsonArray list,int slot,ItemStack item,String revision){if(item.isEmpty())return;JsonObject j=new JsonObject();j.addProperty("slot",slot);j.addProperty("item",BuiltInRegistries.ITEM.getKey(item.getItem()).toString());j.addProperty("amount",item.getCount());String label=item.getHoverName().getString();j.addProperty("label",label.substring(0,Math.min(64,label.length())));if(revision!=null)j.addProperty("revision",revision);if(item.isDamageableItem()){j.addProperty("damage",item.getDamageValue());j.addProperty("maxDamage",item.getMaxDamage());}list.add(j);}
    /** Only receives a frame from the authenticated in-game sender, never a supplied identity. Empty payload revokes. */
    public void receiveFrame(ServerPlayer player,byte[] bytes){
        UUID uuid=player.getUUID();long now=System.currentTimeMillis();
        if(bytes.length==0){
            if(lastFrame.remove(uuid)!=null) frames.put(uuid,new Frame(player.getGameProfile().getName(),uuid.toString(),new byte[0],now));
            return;
        }
        if(bytes.length>28000||bytes.length<4||(bytes[0]&255)!=255||(bytes[1]&255)!=216||now-lastFrame.getOrDefault(uuid,0L)<700)return;
        if(!lastFrame.containsKey(uuid)&&lastFrame.size()>=8){lastFrame.entrySet().removeIf(e->now-e.getValue()>3000);if(lastFrame.size()>=8)return;}
        lastFrame.put(uuid,now);frames.put(uuid,new Frame(player.getGameProfile().getName(),uuid.toString(),bytes.clone(),now));
    }
    private JsonObject body(){JsonObject j=new JsonObject();j.addProperty("serverId",id);return j;}
    private HttpRequest.Builder req(String path){return HttpRequest.newBuilder(URI.create(base+path)).timeout(Duration.ofSeconds(3)).header("X-DOAL-Server",id).header("X-DOAL-Session",session).header("Authorization","Bearer "+token).header("Content-Type","application/json");}
    private void post(String path,JsonObject body) throws Exception{var r=http.send(req(path).POST(HttpRequest.BodyPublishers.ofString(body.toString())).build(),HttpResponse.BodyHandlers.discarding());if(r.statusCode()!=200)throw new IllegalStateException("Bridge status "+r.statusCode());}
    private void exchange(){try{
        if(!registered){var j=body();j.addProperty("serverName",name);j.addProperty("pluginVersion",version);post("/v1/register",j);registered=true;delivered=null;}
        var current=snapshot;if(current==null)return;
        if(current!=delivered){post("/v1/heartbeat",current);delivered=current;}
        var r=http.send(req("/v1/commands?serverId="+URLEncoder.encode(id,StandardCharsets.UTF_8)).GET().build(),HttpResponse.BodyHandlers.ofString());if(r.statusCode()!=200)throw new IllegalStateException("Command status");
        for(var elem:JsonParser.parseString(r.body()).getAsJsonObject().getAsJsonArray("commands")){var command=elem.getAsJsonObject();var result=server.submit(()->execute(command)).get(3,TimeUnit.SECONDS);if(result==null)continue;var ack=body();ack.addProperty("id",command.get("id").getAsString());ack.addProperty("ok",result.ok());post("/v1/ack",ack);}
        for(var entry:frames.entrySet()){Frame f=entry.getValue();if(!frames.remove(entry.getKey(),f)||System.currentTimeMillis()-f.time()>2500)continue;var j=body();j.addProperty("playerUuid",f.uuid());j.addProperty("playerName",f.player());if(f.bytes().length==0)j.addProperty("stopped",true);else j.addProperty("image","data:image/jpeg;base64,"+Base64.getEncoder().encodeToString(f.bytes()));try{post("/v1/pov/frame",j);}catch(Exception ignored){/* A dropped frame must not interrupt management. */}}
    }catch(Exception e){registered=false;}}
    private Result execute(JsonObject cmd){try{
        long now=System.currentTimeMillis(),expiry=cmd.get("expiresAt").getAsLong();results.values().removeIf(r->r.expires()<=now);if(expiry<=now||expiry>now+15000)return null;UUID commandId=UUID.fromString(cmd.get("id").getAsString());if(results.containsKey(commandId))return results.get(commandId);if(results.size()>=100)return new Result(expiry,false);
        String type=cmd.get("type").getAsString();JsonObject data=cmd.getAsJsonObject("payload");boolean ok=false;
        try{ok=switch(type){case "move_stack","remove_stack","give_stack"->inventory.apply(server,type,data);case "list_players"->true;default->action(type,data);};}catch(RuntimeException ignored){}
        Result result=new Result(expiry,ok);results.put(commandId,result);return result;
    }catch(RuntimeException ex){return null;}}
    private boolean action(String type,JsonObject data){
        if(type.equals("save_all")){return server.saveEverything(true,true,true);}
        if(type.equals("broadcast")){String msg=data.get("message").getAsString();if(msg.isBlank()||msg.length()>256||msg.contains("\n")||msg.contains("\r"))return false;server.getPlayerList().broadcastSystemMessage(Component.literal(msg),false);return true;}
        String player=data.get("player").getAsString();if(!player.matches("[A-Za-z0-9_]{1,16}"))return false;ServerPlayer p=server.getPlayerList().getPlayerByName(player);if(p==null)return false;
        switch(type){
            case "heal" -> {if(!p.isAlive())return false;p.setHealth(p.getMaxHealth());return true;}
            case "feed" -> {p.getFoodData().setFoodLevel(20);p.getFoodData().setSaturation(5);return true;}
            case "kick" -> {p.connection.disconnect(Component.literal("Disconnected by server administrator"));return true;}
            case "set_gamemode" -> {String mode=data.get("gamemode").getAsString();if(!Set.of("survival","creative","adventure","spectator").contains(mode))return false;return p.setGameMode(GameType.byName(mode));}
            case "teleport_to_player" -> {String target=data.get("target").getAsString();if(!target.matches("[A-Za-z0-9_]{1,16}"))return false;var q=server.getPlayerList().getPlayerByName(target);if(q==null||q.level()!=p.level())return false;p.teleportTo(q.getX(),q.getY(),q.getZ());return true;}
            default -> {return false;}
        }
    }
    @Override public void close(){frames.clear();worker.shutdownNow();}
}
