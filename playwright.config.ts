import { defineConfig } from "playwright/test";

const staticServerCode = [
  "const http=require('http'),fs=require('fs'),path=require('path');",
  "const root=path.resolve('out');",
  "const types={'.html':'text/html; charset=utf-8','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2','.xml':'application/xml','.txt':'text/plain'};",
  "const resolve=(p)=>{const clean=path.normalize(decodeURIComponent(p.split('?')[0])).replace(/^([/\\\\])+/,'');const base=path.join(root,clean);if(!base.startsWith(root))return null;for(const c of[base,path.join(base,'index.html'),base+'.html']){try{if(fs.statSync(c).isFile())return c;}catch{}}return null;};",
  "http.createServer((req,res)=>{const f=resolve(req.url||'/');const target=f||path.join(root,'404.html');if(!fs.existsSync(target)){res.writeHead(404);return res.end('Not found');}res.writeHead(f?200:404,{'content-type':types[path.extname(target)]||'application/octet-stream','cache-control':'no-cache'});fs.createReadStream(target).pipe(res);}).listen(4410,'127.0.0.1',()=>console.log('e2e-server-ready'));",
].join("");

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 30_000,
  expect: {
    timeout: 8_000,
  },
  use: {
    baseURL: "http://127.0.0.1:4410",
    headless: true,
    viewport: { width: 1280, height: 800 },
    trace: "on-first-retry",
  },
  webServer: {
    command: `node -e "${staticServerCode}"`,
    url: "http://127.0.0.1:4410",
    reuseExistingServer: !process.env.CI,
    timeout: 15_000,
  },
});
