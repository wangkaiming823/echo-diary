import {handlePulseRelay} from '../analytics/relay.mjs';
import {handleApi} from './api.js';
import {assets} from './generated-assets.js';

export default {
  async fetch(request,env) {
    const path = new URL(request.url).pathname;
    if (path==='/api/diary-pulse') return handlePulseRelay(request,env);
    if (path.startsWith('/api/')) return handleApi(request,env);
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
    const key = path==='/' ? '/index.html' : path;
    if (!Object.hasOwn(assets,key)) return new Response('找不到这个页面',{status:404,headers:{'Cache-Control':'no-store'}});
    const {type,data,binary,etag}=assets[key];
    const headers={'Content-Type':type,'Cache-Control':'public, no-cache',ETag:etag,'X-Content-Type-Options':'nosniff'};
    if (request.headers.get('if-none-match')===etag) return new Response(null,{status:304,headers});
    if (request.method==='HEAD') return new Response(null,{headers});
    const body = binary ? Uint8Array.from(atob(data), char=>char.charCodeAt(0)) : data;
    return new Response(body,{headers});
  },
};
