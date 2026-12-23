import { defineConfig } from 'vite';

// https://vitejs.dev/config
const feed = process.env.DOAL_UPDATE_FEED?.trim() ?? '';
if (feed) {
  const url = new URL(feed);
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash)
    throw Error('Use an HTTPS Squirrel feed directory without credentials, a query or a fragment.');
}
export default defineConfig({define: { DOAL_UPDATE_FEED: JSON.stringify(feed) }});
