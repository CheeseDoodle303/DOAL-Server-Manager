import {randomUUID} from 'node:crypto';
import {atomicJson,readJson,type Notice} from './scheduler.ts';
export const webhookEvents=['lifecycle','players','backups','automation','alert','recovery','software','chat'] as const;
export type WebhookEvent=typeof webhookEvents[number];
export type WebhookConfig={enabled:boolean;events:WebhookEvent[]};
export type WebhookState=WebhookConfig&{configured:boolean;status:string;queued:number};
type Saved=WebhookConfig&{encrypted:string};
export type WebhookChange={op:'save';config:WebhookConfig;url:string}|{op:'disconnect'|'test'};
export function webhookUrl(value:unknown){
 if(typeof value!=='string'||value.length>500)throw Error('Invalid Discord webhook URL.');
 const match=/^https:\/\/discord\.com\/api\/(?:v10\/)?webhooks\/(\d{16,21})\/([a-zA-Z0-9_-]{30,200})$/.exec(value);
 if(!match)throw Error('Use a Discord webhook URL from discord.com.');
 return 'https://discord.com/api/v10/webhooks/'+match[1]+'/'+match[2];
}
export function webhookConfig(c:WebhookConfig):WebhookConfig{
 if(!c||typeof c.enabled!=='boolean'||!Array.isArray(c.events)||c.events.length>webhookEvents.length||c.events.some(e=>!webhookEvents.includes(e)))throw Error('Invalid webhook configuration.');
 return {enabled:c.enabled,events:[...new Set(c.events)]};
}
export function webhookBody(messages:string[]){return {content:messages.join('\n').slice(0,1900),allowed_mentions:{parse:[] as string[]}};}
const defaults:WebhookConfig={enabled:false,events:['lifecycle','backups','alert','recovery']};
export class Webhooks {
 private entries=new Map<string,Saved>(); private queues=new Map<string,{id:string;text:string}[]>(); private health=new Map<string,string>(); private pause=new Map<string,number>();private busy=new Set<string>();private ready=false;private writing=false;private timer?:NodeJS.Timeout;
 private file:string;private encrypt:(s:string)=>string;private decrypt:(s:string)=>string;private fetcher:typeof fetch;
 constructor(file:string,encrypt:(s:string)=>string,decrypt:(s:string)=>string,fetcher:typeof fetch=fetch){this.file=file;this.encrypt=encrypt;this.decrypt=decrypt;this.fetcher=fetcher;}
 async init(){const data=await readJson<Record<string,Saved>>(this.file,{});if(!data||typeof data!=='object'||Array.isArray(data)||Object.keys(data).length>1000)throw Error('Invalid webhook settings.');for(const [id,c] of Object.entries(data)){if(typeof c.encrypted!=='string'||!c.encrypted||c.encrypted.length>4096)throw Error('Invalid webhook credential.');this.entries.set(id,{...webhookConfig(c),encrypted:c.encrypted});}this.ready=true;this.timer=setInterval(()=>{for(const id of this.entries.keys())void this.flush(id);},5000);this.timer.unref();}
 close(){this.ready=false;clearInterval(this.timer);this.queues.clear();}
 state(id:string):WebhookState{if(!this.ready)throw Error('Webhook settings unavailable. Existing data preserved.');const c=this.entries.get(id);return {...webhookConfig(c??defaults),configured:!!c,status:this.health.get(id)??(c?'Configured':'Not configured'),queued:this.queues.get(id)?.length??0};}
 async change(id:string,c:WebhookChange){if(!this.ready||this.writing)throw Error('Webhook settings unavailable or busy.');if(this.busy.has(id))throw Error('Wait for the current webhook delivery.');if(!c||!['save','disconnect','test'].includes(c.op))throw Error('Invalid webhook action.');
  if(c.op==='test'){const entry=this.entries.get(id);if(!entry)throw Error('Configure a webhook first.');await this.send(id,entry,['DOAL connection test.']);return this.state(id);}
  this.writing=true;try{const next=new Map(this.entries);if(c.op==='save'){const conf=webhookConfig(c.config);if(typeof c.url!=='string')throw Error('Invalid webhook URL.');const encrypted=c.url?this.encrypt(webhookUrl(c.url)):next.get(id)?.encrypted;if(!encrypted)throw Error('Enter a webhook URL.');next.set(id,{...conf,encrypted});}else next.delete(id);
   await atomicJson(this.file,Object.fromEntries(next));this.entries=next;this.queues.delete(id);this.pause.delete(id);this.health.set(id,c.op==='save'?'Saved. Use Test to verify.':'Disconnected');return this.state(id);
  }finally{this.writing=false;}
 }
 enqueue(n:Notice){if(!this.ready)return;const c=this.entries.get(n.serverId);if(!c?.enabled||!c.events.includes(n.category as WebhookEvent))return;const q=this.queues.get(n.serverId)??[];q.push({id:randomUUID(),text:n.message.replace(/[\x00-\x1f\x7f]/g,' ').slice(0,440)});this.queues.set(n.serverId,q.slice(-50));}
 private async send(id:string,c:Saved,messages:string[]){if(Date.now()<(this.pause.get(id)??0))throw Error('Webhook rate limited; try later.');this.busy.add(id);try{const url=webhookUrl(this.decrypt(c.encrypted));const res=await this.fetcher(url+'?wait=true',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(webhookBody(messages)),redirect:'error',signal:AbortSignal.timeout(10000)});void res.body?.cancel().catch(()=>{});if(!res.ok){this.pause.set(id,Date.now()+1000*(res.status===429?Math.min(3600,Math.max(5,Number(res.headers.get('retry-after'))||30)):60));this.health.set(id,'Discord HTTP '+res.status);throw Error('Discord webhook returned HTTP '+res.status+'.');}this.health.set(id,'Delivered '+new Date().toLocaleTimeString());}catch(e){this.pause.set(id,Math.max(Date.now()+15000,this.pause.get(id)??0));if(!this.health.get(id)?.startsWith('Discord HTTP'))this.health.set(id,'Delivery failed. Check URL and network.');throw Error('Discord webhook delivery failed. Check status and configuration.');}finally{this.busy.delete(id);}}
 async flush(id:string){const c=this.entries.get(id),q=this.queues.get(id);if(!this.ready||this.writing||!c?.enabled||!q?.length||this.busy.has(id)||Date.now()<(this.pause.get(id)??0))return;const batch=q.slice(0,4);try{await this.send(id,c,batch.map(x=>x.text));if(this.entries.get(id)===c){const sent=new Set(batch.map(x=>x.id));this.queues.set(id,(this.queues.get(id)??[]).filter(x=>!sent.has(x.id)));}}catch{/* Keep bounded queued messages for later retry; never include the URL in error messages. */}}
}
