import { generateKeyPairSync, randomBytes, sign, X509Certificate } from 'node:crypto';
// A short-lived self-signed ECDSA certificate. Trust is established by the locally displayed pairing bundle, not a public CA.
const der=(tag:number,...parts:Buffer[])=>{const body=Buffer.concat(parts);let length:Buffer;if(body.length<128)length=Buffer.from([body.length]);else{const bytes:number[]=[];let n=body.length;while(n){bytes.unshift(n&255);n>>>=8;}length=Buffer.from([128|bytes.length,...bytes]);}return Buffer.concat([Buffer.from([tag]),length,body]);};
const seq=(...x:Buffer[])=>der(0x30,...x);
const oid=(hex:string)=>der(6,Buffer.from(hex,'hex'));
const pem=(label:string,body:Buffer)=>`-----BEGIN ${label}-----\n${body.toString('base64').match(/.{1,64}/g)?.join('\n')}\n-----END ${label}-----\n`;
const utc=(d:Date)=>der(23,Buffer.from(d.toISOString().slice(2,19).replace(/[-:T]/g,'')+'Z'));
export function hostIdentity(days=1){
 if(!Number.isInteger(days)||days<1||days>365)throw Error('Invalid certificate lifetime.');
 const keys=generateKeyPairSync('ec',{namedCurve:'prime256v1'});
 const alg=seq(oid('2a8648ce3d040302'));
 const name=seq(der(0x31,seq(oid('550403'),der(12,Buffer.from('doal-host')))));
 const serial=randomBytes(16);serial[0]&=127;if(!serial[0])serial[0]=1;
 const san=seq(oid('551d11'),der(4,seq(der(0x82,Buffer.from('doal-host')))));
 const tbs=seq(der(0xa0,der(2,Buffer.from([2]))),der(2,serial),alg,name,seq(utc(new Date(Date.now()-60000)),utc(new Date(Date.now()+days*86400000))),name,keys.publicKey.export({format:'der',type:'spki'}),der(0xa3,seq(san)));
 const cert=pem('CERTIFICATE',seq(tbs,alg,der(3,Buffer.from([0]),sign('sha256',tbs,keys.privateKey))));
 const key=keys.privateKey.export({format:'pem',type:'pkcs8'}).toString();
 return {cert,key,fingerprint:new X509Certificate(cert).fingerprint256};
}
