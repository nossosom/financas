// Finanças da Casa · abre rápido pela memória do celular e atualiza por trás
const C = 'financas-v5';
const F = ['./', 'index.html', 'app.css?v=4', 'app.js?v=3', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(C).then(c => c.addAll(F))); self.skipWaiting(); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x.startsWith('financas-') && x !== C).map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  // extrato que veio pelo Compartilhar do Android: guarda os arquivos e abre o app na tela do extrato
  if (e.request.method === 'POST' && u.searchParams.has('compartilhar')) {
    e.respondWith((async () => {
      try {
        const fd = await e.request.formData();
        const c = await caches.open('financas-compartilhado');
        for (const k of await c.keys()) await c.delete(k);
        let i = 0;
        for (const f of fd.getAll('arquivos')) if (f && f.size) await c.put('./compartilhado/' + (i++), new Response(f, { headers: { 'content-type': f.type || '', 'x-nome': encodeURIComponent(f.name || 'extrato') } }));
      } catch (_e) { /* abre a tela do extrato mesmo assim */ }
      return Response.redirect('./?extrato=1', 303);
    })());
    return;
  }
  if (u.origin !== location.origin || e.request.method !== 'GET' || !u.pathname.startsWith(new URL('./', self.registration.scope).pathname)) return;
  // página: tenta a rede por até 2,5 s; se demorar, abre a guardada
  // a página sempre confere com o servidor (sem isso o navegador usa a cópia de até 10 min do GitHub e o app novo demora a chegar)
  const rede = fetch(e.request.mode === 'navigate' ? new Request(e.request.url, { cache: 'no-cache', credentials: 'same-origin' }) : e.request).then(r => { if (r.ok) { const cp = r.clone(); caches.open(C).then(c => c.put(e.request, cp)); } return r; });
  const guardada = () => caches.match(e.request, { ignoreSearch: u.pathname.endsWith('/') || u.pathname.endsWith('index.html') }).then(r => r || caches.match('./'));
  e.respondWith(Promise.race([rede, new Promise(res => setTimeout(() => guardada().then(r => r && res(r)), 2500))]).catch(guardada));
});
