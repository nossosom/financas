// Confere a ordem de carga dos scripts comuns de cada página: nada que roda na carga
// pode usar função ou let/const/class de um script que vem depois (função só é "içada" dentro do próprio arquivo).
import * as acorn from 'acorn';
import fs from 'node:fs';
import path from 'node:path';
const ehFn = n => /Function/.test(n.type);
function nomesUsados(no, pular) {
  const out = []; const pilha = [no]; const chamados = new Set();
  while (pilha.length) {
    const n = pilha.pop(); if (!n || typeof n.type !== 'string') continue;
    if (n !== no && ehFn(n) && pular) continue;
    if (n.type === 'Identifier') out.push([n.name, chamados.has(n)]);
    if ((n.type === 'CallExpression' || n.type === 'NewExpression') && n.callee.type === 'Identifier') chamados.add(n.callee);
    for (const k of Object.keys(n)) {
      if (k === 'loc') continue;
      const v = n[k];
      if (n.type === 'MemberExpression' && k === 'property' && !n.computed) continue;
      if (n.type === 'Property' && k === 'key' && !n.computed) continue;
      if ((n.type === 'MethodDefinition' || n.type === 'PropertyDefinition') && k === 'key' && !n.computed) continue;
      if (Array.isArray(v)) v.forEach(x => x && typeof x.type === 'string' && pilha.push(x));
      else if (v && typeof v.type === 'string') pilha.push(v);
    }
    // IIFE: o corpo roda na hora
    if (n.type === 'CallExpression' && ehFn(n.callee)) pilha.push(n.callee.body);
  }
  return out;
}
export function conferirOrdem(arquivos) {
  const defs = new Map(); const corpos = new Map(); const erros = [];
  const asts = arquivos.map((a, i) => {
    const ast = acorn.parse(fs.readFileSync(a, 'utf8'), { ecmaVersion: 'latest', sourceType: 'script' });
    for (const n of ast.body) {
      if (n.type === 'FunctionDeclaration') { defs.set(n.id.name, i); corpos.set(n.id.name, n.body); }
      else if (n.type === 'ClassDeclaration') defs.set(n.id.name, i);
      else if (n.type === 'VariableDeclaration') for (const d of n.declarations) for (const [x] of nomesUsados(d.id, false)) if (d.id.type === 'Identifier' ? x === d.id.name : true) defs.set(x, i);
    }
    return ast;
  });
  asts.forEach((ast, i) => {
    for (const n of ast.body) {
      if (n.type === 'FunctionDeclaration') continue;
      const visto = new Set(); const fila = nomesUsados(n, true).map(([x, c]) => [x, c, null]);
      while (fila.length) {
        const [x, c, via] = fila.pop(); if (!defs.has(x)) continue; const ch = x + (c ? '()' : ''); if (visto.has(ch)) continue; visto.add(ch);
        if (defs.get(x) > i) erros.push(`${path.basename(arquivos[i])}: na carga usa ${x}${via ? ' (por ' + via + ')' : ''}, que só existe em ${path.basename(arquivos[defs.get(x)])}`);
        if (c && corpos.has(x)) for (const [y, c2] of nomesUsados(corpos.get(x), true)) fila.push([y, c2, via || x]);
      }
    }
  });
  return erros;
}

// cada página do app: os scripts comuns (src local, sem module/defer/async), na ordem em que carregam
import { fileURLToPath } from 'node:url';
import { CONFIG } from './config.mjs';
const RAIZ = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let falhas = 0, paginas = 0;
for (const pasta of CONFIG.pastas) {
  const dir = path.join(RAIZ, pasta);
  for (const html of fs.readdirSync(dir).filter((f) => f.endsWith('.html'))) {
    const t = fs.readFileSync(path.join(dir, html), 'utf8');
    const scripts = [...t.matchAll(/<script\b([^>]*)>/g)].map((m) => m[1])
      .filter((a) => /\bsrc=/.test(a) && !/type=["']?module|\bdefer\b|\basync\b/.test(a))
      .map((a) => a.match(/src=["']?([^"' >?]+)/)[1]).filter((s) => !/^(https?:)?\/\//.test(s))
      .map((s) => path.join(dir, s));
    if (scripts.length < 2) continue;
    paginas++;
    for (const e of conferirOrdem(scripts)) { falhas++; console.log(`✗ ${path.join(pasta, html)}: ${e}`); }
  }
}
if (falhas) { console.log(`\n${falhas} uso(s) antes da hora: mude a parte de lugar ou leve o código que roda na carga para depois.`); process.exit(1); }
console.log(`Ordem dos scripts ok (${paginas} página(s) com mais de um script).`);
