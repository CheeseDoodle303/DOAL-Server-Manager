import { defineConfig } from 'vite';

import {createPublicKey} from 'node:crypto';

const publicKey=process.env.DOAL_UPDATE_PUBLIC_KEY?.trim() ?? '';
if(publicKey){
  const key=createPublicKey({key:Buffer.from(publicKey,'base64'),format:'der',type:'spki'});
  if(key.asymmetricKeyType!=='ed25519' || key.export({format:'der',type:'spki'}).toString('base64')!==publicKey)
    throw Error('Expected an Ed25519 public key in base64 DER SPKI format.');
  if(process.env.DOAL_UPDATE_FEED?.trim())throw Error('Select a single update source.');
}
const feed = process.env.DOAL_UPDATE_FEED?.trim() ?? '';
if (feed) {
  const url = new URL(feed);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw Error('Use an HTTPS Squirrel feed directory without credentials, a query or a fragment.');
}
export default defineConfig({define: { DOAL_UPDATE_PUBLIC_KEY: JSON.stringify(publicKey), DOAL_UPDATE_FEED: JSON.stringify(feed) }});
