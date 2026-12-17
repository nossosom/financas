// Na publicação: troca cada "?v=..." de arquivo local pela impressão digital do conteúdo
// e dá ao cache do app (sw.js) um nome novo sempre que algum arquivo muda.
// Assim ninguém precisa lembrar de subir a versão à mão.
// Uso: node ferramentas/versoes.mjs <pasta-do-site>
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const raiz = path.resolve(process.argv[2] || '.');
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex').slice(0, 8);
const arquivos = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = path.join(d, e.name);
  return e.isDirectory() ? (e.name.startsWith('.') || e.name === 'node_modules' ? [] : arquivos(p)) : [p];
});

const todos = arquivos(raiz);
const paginas = todos.filter((f) => /\.(html|js|css)$/.test(f) && !/sw\.js$/.test(f));
let trocas = 0;
for (const f of paginas) {
  const t = fs.readFileSync(f, 'utf8');
  const n = t.replace(/((?:src|href)\s*=\s*["'])([^"'?#:]+\.(?:js|css|webmanifest|png|svg|woff2))\?v=[\w.-]+/g, (m, pre, rel) => {
    const alvo = path.resolve(path.dirname(f), rel);
    if (!alvo.startsWith(raiz) || !fs.existsSync(alvo)) return m;
    trocas++;
    return `${pre}${rel}?v=${hash(fs.readFileSync(alvo))}`;
  });
  if (n !== t) fs.writeFileSync(f, n);
}

// Nome do cache: impressão digital de tudo que o app usa (depois das trocas acima).
// (um sw.js sem lista de arquivos, como o que só leva a outro endereço, fica como está)
for (const sw of todos.filter((f) => path.basename(f) === 'sw.js' && /const F\s*=/.test(fs.readFileSync(f, 'utf8')))) {
  const pasta = path.dirname(sw);
  const h = crypto.createHash('sha256');
  for (const f of arquivos(pasta).filter((x) => x !== sw && /\.(html|js|css|webmanifest|json)$/.test(x)).sort()) h.update(f.slice(raiz.length) + '\0' + fs.readFileSync(f));
  h.update(fs.readFileSync(sw));
  // a lista que o service worker guarda na instalação usa as mesmas versões das páginas
  let t = fs.readFileSync(sw, 'utf8').replace(/'([^'?:]+\.(?:js|css))\?v=[\w.-]+'/g, (m, r) => {
    const alvo = path.resolve(pasta, r);
    return fs.existsSync(alvo) ? `'${r}?v=${hash(fs.readFileSync(alvo))}'` : m;
  });
  const d = h.digest('hex').slice(0, 10);
  const n = t.replace(/const C\s*=\s*'([a-z]+)-[\w.-]+'/, (m, app) => `const C='${app}-${d}'`);
  if (n === t) { console.error(`${path.relative(raiz, sw)}: não achei "const C='<app>-...'"`); process.exit(1); }
  fs.writeFileSync(sw, n);
  console.log(`${path.relative(raiz, sw)}: ${n.match(/const C='[^']+'/)[0]}`);
}
console.log(`versões trocadas: ${trocas}`);
