// Finanças da Casa · abre rápido pela memória do celular e atualiza por trás
const C = 'financas-v22';
const F = ['./', 'index.html', 'app.css?v=16', 'app-detalhes.css?v=1', 'app-base.js?v=1', 'app-folha.js?v=1', 'app-resumo.js?v=1', 'app-extrato.js?v=1', 'app-detalhes.js?v=1', 'app-inicio.js?v=1', 'manifest.webmanifest', 'icon-192.png', 'icon-512.png', 'icon-180.png'];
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

// avisos de vencimento (Web Push)
self.addEventListener('push', e => {
  let d = {}; try { d = e.data ? e.data.json() : {}; } catch (_e) { d = { title: 'Finanças da Casa', body: e.data ? e.data.text() : '' }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Finanças da Casa', { body: d.body || '', tag: d.tag || 'financas', icon: 'icon-192.png', badge: 'icon-192.png', lang: 'pt-BR', data: { url: d.url || './' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const alvo = new URL(e.notification.data?.url || './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(cs => {
    const c = cs.find(x => x.url.startsWith(self.registration.scope));
    if (c) return c.focus().then(w => (w || c).navigate ? (w || c).navigate(alvo) : null).catch(() => self.clients.openWindow(alvo));
    return self.clients.openWindow(alvo);
  }));
});
