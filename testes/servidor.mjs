// Servidor local só para os testes: serve a pasta do repositório em /<app>/ (igual ao GitHub Pages).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CONFIG } from './config.mjs';

// SITE_RAIZ: outra cópia do site (a comparação de visual serve a versão anterior por aqui)
const RAIZ = path.resolve(process.env.SITE_RAIZ || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const BASE = '/' + CONFIG.app + '/';
const PORTA = Number(process.env.PORTA || 4173);
const TIPOS = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon' };

http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (!u.pathname.startsWith(BASE)) { res.writeHead(302, { Location: BASE }); return res.end(); }
  let arq = path.join(RAIZ, decodeURIComponent(u.pathname.slice(BASE.length)));
  if (!arq.startsWith(RAIZ)) { res.writeHead(403); return res.end(); }
  if (fs.existsSync(arq) && fs.statSync(arq).isDirectory()) arq = path.join(arq, 'index.html');
  if (!fs.existsSync(arq)) { res.writeHead(404); return res.end('404'); }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(arq)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(arq).pipe(res);
}).listen(PORTA, () => console.log('servidor de teste em http://localhost:' + PORTA + BASE));
