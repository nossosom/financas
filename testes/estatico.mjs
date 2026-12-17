// Testes que não precisam de navegador: rodam em segundos e pegam o que derruba o app inteiro.
// 1) todo .js e todo <script> das páginas compila (erro de sintaxe deixa a tela em branco);
// 2) todo arquivo que uma página ou o service worker pede existe (arquivo faltando quebra a instalação);
// 3) nenhum id repetido numa página;
// 4) tamanho: arquivo acima de 40 KB não entra (os grandes de hoje têm teto e só podem diminuir),
//    e código grande dentro do HTML também não (vai para um .js ou .css próprio);
// 5) nada com cara de segredo no repositório, que é público.
// Mesmo modelo do app BZD (nossosom/bzd, testes/estatico.mjs).
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { CONFIG } from './config.mjs';

const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const erros = [];
const rel = (f) => path.relative(RAIZ, f).split(path.sep).join('/');
const todos = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory()) return e.name.startsWith('.') || ['node_modules', 'test-results'].includes(e.name) ? [] : todos(p);
  return [p];
});
const ARQ = todos(RAIZ);

function compila(codigo, onde) {
  try { new vm.Script(codigo, { filename: onde }); } catch (e) { erros.push(`${onde}: erro de sintaxe: ${e.message}`); }
}

// 1, 2 e 3: páginas e scripts do site
for (const pasta of CONFIG.pastas) {
  const dir = path.join(RAIZ, pasta);
  for (const nome of fs.readdirSync(dir)) {
    const f = path.join(dir, nome);
    if (nome.endsWith('.js')) compila(fs.readFileSync(f, 'utf8'), rel(f));
    if (!nome.endsWith('.html')) continue;
    const html = fs.readFileSync(f, 'utf8');
    let n = 0;
    for (const m of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/gi)) {
      n++;
      if (!/type=["']?(application\/(ld\+)?json|text\/template)/i.test(m[1])) compila(m[2], `${rel(f)} (script ${n})`);
    }
    for (const m of html.matchAll(/\b(?:src|href)=["']([^"'#?:]+?)(?:\?[^"']*)?["']/g)) {
      const alvo = m[1];
      if (!/\.(js|css|png|svg|webmanifest|woff2|ico|json|html)$/i.test(alvo) || alvo.startsWith('//')) continue;
      if (!fs.existsSync(path.join(dir, alvo))) erros.push(`${rel(f)}: pede "${alvo}", que não existe`);
    }
    const semScript = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<!--[\s\S]*?-->/g, '');
    const vistos = new Map();
    for (const m of semScript.matchAll(/\sid=["']([^"'${}]+)["']/g)) vistos.set(m[1], (vistos.get(m[1]) || 0) + 1);
    for (const [id, q] of vistos) if (q > 1) erros.push(`${rel(f)}: id "${id}" aparece ${q} vezes`);
    // 4b) código grande embutido na página
    for (const m of html.matchAll(/<(script|style)(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/\1>/gi)) {
      if (Buffer.byteLength(m[2]) > 4000) erros.push(`${rel(f)}: ${m[1]} embutido com ${Buffer.byteLength(m[2])} bytes; passe para um arquivo .${m[1] === 'style' ? 'css' : 'js'} próprio`);
    }
  }
}

// 2b) service worker: tudo o que ele guarda na instalação precisa existir
for (const sw of CONFIG.sw) {
  const f = path.join(RAIZ, sw), t = fs.readFileSync(f, 'utf8'), base = path.dirname(f);
  const lista = [...t.matchAll(/(?:addAll\(|const F\s*=\s*)\[([^\]]*)\]/g)].flatMap((m) => [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]));
  if (!lista.length) erros.push(`${sw}: não achei a lista de arquivos guardados na instalação`);
  for (const a of lista) if (a !== './' && !fs.existsSync(path.join(base, a.split('?')[0]))) erros.push(`${sw}: guarda "${a}", que não existe`);
  if (!/const C\s*=\s*'[a-z]+-[\w.-]+'/.test(t)) erros.push(`${sw}: o nome do cache precisa ser "const C='<app>-...'" (a publicação troca sozinha)`);
}

// 4) tamanho dos arquivos de código
const LIMITE = 40000;
for (const f of ARQ.filter((x) => /\.(js|ts|css|html|mjs)$/.test(x) && !rel(x).startsWith('testes/'))) {
  const r = rel(f), tam = fs.statSync(f).size, teto = (CONFIG.teto || {})[r];
  if (teto != null) { if (tam > teto) erros.push(`${r}: ${tam} bytes passou do teto de ${teto}; divida em arquivos menores em vez de crescer`); }
  else if (tam > LIMITE) erros.push(`${r}: ${tam} bytes; arquivo de código acima de ${LIMITE} bytes vira dois`);
}
for (const r of Object.keys((CONFIG.teto || {}))) if (!fs.existsSync(path.join(RAIZ, r))) erros.push(`config.mjs: teto para "${r}", que não existe mais; tire da lista`);

// 5) segredos
for (const f of ARQ.filter((x) => /\.(js|ts|mjs|html|css|json|md|sql|yml|webmanifest)$/.test(x) && !/package-lock\.json$|deno\.lock$/.test(x))) {
  const t = fs.readFileSync(f, 'utf8');
  if (/eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{20,}|sb_secret_[A-Za-z0-9]|sbp_[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY/.test(t)) erros.push(`${rel(f)}: tem algo com cara de chave ou token; segredo fica só no Supabase`);
}

if (erros.length) { console.error(erros.map((e) => '✗ ' + e).join('\n')); process.exit(1); }
console.log('✓ testes estáticos: scripts compilam, arquivos existem, sem id repetido, tamanhos em ordem e nenhum segredo');
