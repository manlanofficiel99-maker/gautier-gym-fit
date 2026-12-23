import http from 'node:http'; import { readFile } from 'node:fs/promises'; import path from 'node:path';
const T={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.svg':'image/svg+xml','.woff2':'font/woff2'}, R=path.resolve('site');
http.createServer(async(q,s)=>{const p=path.join(R,decodeURIComponent(new URL(q.url,'http://x').pathname));const f=p.endsWith(path.sep)?p+'index.html':p;if(!f.startsWith(R)){s.writeHead(403).end();return}
try{const b=await readFile(f);s.writeHead(200,{'content-type':T[path.extname(f)]||'application/octet-stream','cache-control':'no-store'}).end(b)}catch{s.writeHead(404).end('404')}}).listen(4173,'127.0.0.1');
