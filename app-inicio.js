// Finanças da Casa · segurar para pagar, pizza, busca, avisos no celular e início (parte do app; as partes dividem as mesmas variáveis globais)
'use strict';
// ---------- segurar o dedo na conta = paga ----------
function ligarSegurar(m) {
  m.querySelectorAll('.it[data-id]').forEach(row => {
    const btn = row.querySelector('.pg-b'); if (!btn) return; // já paga ou sem permissão
    let t = null, ini = null, foi = false;
    const para = () => { clearTimeout(t); t = null; row.classList.remove('segura'); };
    row.addEventListener('pointerdown', ev => {
      if (ev.button > 0 || ev.target.closest('.pg-b,.pix,[data-pix],[data-semchave],a')) return;
      ini = { x: ev.clientX, y: ev.clientY }; foi = false;
      row.classList.add('segura');
      t = setTimeout(() => {
        t = null; foi = true; row.classList.remove('segura');
        if (!ls.get('dica_seg', false)) { ls.set('dica_seg', true); $('#dicaSeg')?.remove(); }
        pagarRapido(row.dataset.id, btn);
      }, 550);
    });
    row.addEventListener('pointermove', ev => { if (t && ini && (Math.abs(ev.clientX - ini.x) > 10 || Math.abs(ev.clientY - ini.y) > 10)) para(); });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(k => row.addEventListener(k, () => { if (t) para(); }));
    row.addEventListener('click', ev => { if (foi) { ev.stopPropagation(); ev.preventDefault(); foi = false; } }, true);
    row.addEventListener('contextmenu', ev => { if (t || foi) ev.preventDefault(); });
  });
}

// ---------- pizza: contas do mês de cada pessoa ----------
function pizzaPessoas(ls_) {
  const qs = [...new Set(ls_.map(l => l.quem).filter(Boolean))].sort((x, y) => (y === eu()?.quem) - (x === eu()?.quem) || String(x).localeCompare(String(y)));
  if (qs.length < 2) return '';
  const val = l => Number((l.status === 'pago' ? (l.valor_pago ?? l.valor) : l.valor) || 0);
  const d = qs.map((q, i) => { const it = ls_.filter(l => l.quem === q); return { q, i, tot: soma(it, val), pago: soma(it.filter(l => l.status === 'pago'), val), n: it.length }; });
  const tot = d.reduce((a, x) => a + x.tot, 0); if (!tot) return '';
  const r = 34, c = 2 * Math.PI * r; let acc = 0;
  const fat = d.map(x => { const len = x.tot / tot * c, gap = d.length > 1 ? Math.min(3, len / 3) : 0; const f = '<circle class="pz pz' + (x.i % 3) + '" data-rola="p-' + slug(x.q) + '" cx="44" cy="44" r="' + r + '" stroke-dasharray="' + Math.max(.1, len - gap).toFixed(2) + ' ' + c.toFixed(2) + '" stroke-dashoffset="' + (-acc).toFixed(2) + '"><title>' + esc(x.q) + ': ' + brl(x.tot) + '</title></circle>'; acc += len; return f; }).join('');
  const nome = q => q === eu()?.quem ? 'Você' : q;
  const desc = d.map(x => nome(x.q) + ' ' + Math.round(x.tot / tot * 100) + '%').join(', ');
  return '<section class="pizza" aria-label="Contas de ' + esc(nomeMes(MES)) + ' por pessoa">' +
    '<svg class="pzg" viewBox="0 0 88 88" role="img" aria-label="Contas do mês por pessoa: ' + esc(desc) + '">' + fat + '<text x="44" y="43" class="pzt">' + esc(brlK(tot).replace('R$ ', '')) + '</text><text x="44" y="55" class="pzs">no mês</text></svg>' +
    '<div class="pzl">' + d.map(x => '<button class="pzr" data-rola="p-' + slug(x.q) + '"><span class="pzd pz' + (x.i % 3) + '" aria-hidden="true"></span><span class="tx"><span class="nm">' + esc(nome(x.q)) + ' <small>' + Math.round(x.tot / tot * 100) + '%</small></span><b class="num">' + brl(x.tot) + '</b><span class="sub mu">' + (x.pago >= x.tot - .005 ? 'tudo pago' : x.pago < .005 ? 'nada pago ainda' : 'pago ' + brl(x.pago)) + '</span></span>' + CHEV + '</button>').join('') + '</div></section>';
}

// ---------- busca rápida ----------
let BUSCA_Q = '';
const semAc = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
function achouValor(q, v) {
  const t = q.replace(/[^\d,.]/g, ''); if (!t || !/\d/.test(t) || v === null || v === undefined) return false;
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t);
  return isFinite(n) && n > 0 && Math.abs(Number(v) - n) < (t.includes(',') || t.includes('.') ? 0.01 : 1);
}
function buscar(q) {
  const k = semAc(q).trim(); if (k.length < 2) return null;
  const tem = (...xs) => xs.some(x => semAc(x).includes(k));
  const lanc = (S?.lanc || []).filter(l => !l.apagado && (tem(l.nome, l.quem, l.obs) || achouValor(q, l.valor) || achouValor(q, l.valor_pago)))
    .sort((a, b) => (a.status === 'pago') - (b.status === 'pago') || a.vencimento.localeCompare(b.vencimento));
  const contas = (S?.contas || []).filter(c => tem(c.nome, c.pix_nome, c.categoria) || achouValor(q, c.valor));
  const mov = (REL?.mov || []).filter(m => tem(m.descricao, m.categoria, m.meio) || achouValor(q, m.valor));
  return { lanc, contas, mov };
}
function abrirBusca() {
  const fn = () => {
    folha('<h2 id="shT">Buscar</h2><label class="f busca"><span class="hide">Buscar</span><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg><input id="bq" type="search" enterkeyhint="search" autocomplete="off" placeholder="Conta, categoria ou valor" value="' + esc(BUSCA_Q) + '"' + (BUSCA_Q ? '' : ' autofocus') + '></label><div id="bres" aria-live="polite"></div>', s => {
      const inp = s.querySelector('#bq'), res = s.querySelector('#bres');
      const mostra = () => {
        BUSCA_Q = inp.value; const r = buscar(BUSCA_Q);
        if (!r) { res.innerHTML = '<p class="mu bdica">Digite pelo menos 2 letras. Procura nas contas de ' + esc(nomeMes(MES)) + ', nas atrasadas e nas contas fixas' + (admin() ? ', e nos movimentos deste mês e do anterior' : '') + '. Um valor como 150 ou 89,90 também serve.</p>'; return; }
        let h = '';
        if (r.lanc.length) h += secF('Contas de ' + nomeMes(MES), plural(r.lanc.length, 'conta', 'contas')) + lista(r.lanc.slice(0, 40), rowL);
        if (r.contas.length) h += secF('Contas fixas', plural(r.contas.length, 'conta', 'contas')) + '<div class="box dlb">' + r.contas.slice(0, 20).map(c => '<button class="dl" data-cfx="' + c.id + '"><span class="dd" aria-hidden="true">' + (c.dia_txt && /fim/i.test(c.dia_txt) ? 'fim' : (c.dia || '—')) + '</span><span class="tx"><span class="nm">' + esc(c.nome) + '</span><span class="sub"><span>todo mês</span>' + (c.quem ? '<span>' + esc(c.quem) + '</span>' : '') + '</span></span><span class="v">' + (c.valor === null ? 'varia' : brl(c.valor)) + '</span>' + CHEV + '</button>').join('') + '</div>';
        if (r.mov.length) h += secF('Movimentos', plural(r.mov.length, 'movimento', 'movimentos')) + lista(r.mov.slice(0, 40), rowM);
        if (!h) h = '<div class="box vazio"><b>Nada com “' + esc(BUSCA_Q.trim()) + '”</b>Tente outra palavra ou só o começo do nome.</div>';
        res.innerHTML = h;
        ligarToques(res, true);
        res.querySelectorAll('[data-cfx]').forEach(b => b.onclick = () => { const id = b.dataset.cfx; fecharFolha(true); setTimeout(() => editarFixa(id), 80); });
      };
      inp.addEventListener('input', mostra);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); });
      mostra();
    });
  };
  if (admin() && !REL && !REL_CARREGANDO) carregarRel().then(() => { if (FOLHA && CUR === fn) refazFolha(); }).catch(() => {});
  FOLHA ? sub(fn) : abre(fn);
}

// ---------- avisos no celular (Web Push) ----------
const ehIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const instalado = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
function b64u(s) { const p = '='.repeat((4 - s.length % 4) % 4), b = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(b, c => c.charCodeAt(0)); }
async function avisoSub() { try { const r = await navigator.serviceWorker.ready; return await r.pushManager.getSubscription(); } catch (e) { return null; } }
function aparelho() { const u = navigator.userAgent; return /iPhone/.test(u) ? 'iPhone' : /iPad/.test(u) ? 'iPad' : /Android/.test(u) ? 'Android' : /Windows/.test(u) ? 'Windows' : /Mac/.test(u) ? 'Mac' : 'Navegador'; }
async function avisosLigar() {
  const b = $('#tgAviso'), tx = $('#avisoTx'), sw = $('#avisoSw'); if (!b) return;
  const pinta = (on, msg) => { b.setAttribute('aria-checked', String(on)); sw.classList.toggle('on', on); tx.textContent = msg; };
  const quando = 'Às 8h, no dia anterior e no dia do vencimento das suas contas. Cartão fica de fora.' + (admin() ? ' E todo dia às 8h o resumo do mês: o que entrou, o que falta pagar e a próxima conta.' : '');
  const pode = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
  if (!pode) { pinta(false, ehIOS() && !instalado() ? 'No iPhone, os avisos só funcionam com o app instalado: Compartilhar › Adicionar à Tela de Início, e abra por lá.' : 'Este navegador não recebe avisos. Use o app instalado no celular.'); b.onclick = () => toast(tx.textContent); return; }
  if (Notification.permission === 'denied') { pinta(false, 'Os avisos estão bloqueados para este app nas configurações do celular. Libere lá e volte aqui.'); b.onclick = () => toast(tx.textContent); return; }
  const sub0 = await avisoSub();
  pinta(!!sub0 && Notification.permission === 'granted', sub0 && Notification.permission === 'granted' ? 'Ligado neste celular. ' + quando : quando);
  b.onclick = async () => {
    if (b.disabled) return; b.disabled = true;
    try {
      const atual = await avisoSub();
      if (atual && Notification.permission === 'granted') {
        try { await api('push_sair', { endpoint: atual.endpoint }); } catch (e) {}
        await atual.unsubscribe(); pinta(false, quando); toast('Avisos desligados neste celular.'); return;
      }
      tx.textContent = 'Ligando…';
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { pinta(false, perm === 'denied' ? 'Você não permitiu os avisos. Dá para liberar nas configurações do celular.' : quando); return; }
      const { chave } = await api('push_chave');
      const reg = await navigator.serviceWorker.ready;
      const s = atual || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64u(chave) });
      const r = await api('push_inscrever', { sub: s.toJSON(), aparelho: aparelho() });
      if (admin()) fetch(API + '-resumo', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: COD }) }).catch(() => {});
      pinta(true, 'Ligado neste celular. ' + quando);
      vib([10, 40, 14]);
      toast(r.enviados ? 'Pronto. Mandei um aviso de teste agora.' : 'Avisos ligados.');
    } catch (e) { pinta(false, quando); toast('Não consegui ligar os avisos: ' + (e.message || e)); }
    finally { b.disabled = false; }
  };
}

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
(function inicio() {
  const q = new URLSearchParams(location.search);
  const v = q.get('v'); if (v && ['pagar', 'resumo', 'saldo', 'fixas', 'mais'].includes(v)) VIEW = v;
  const ext = q.has('extrato') || v === 'extrato';
  if (q.has('c') || q.has('v') || q.has('extrato')) history.replaceState(null, '', location.pathname);
  if (ext && COD) setTimeout(async () => { const fs = q.has('extrato') ? await arquivosCompartilhados() : []; if (admin()) abrirExtrato(fs); else if (fs.length) toast('Só o Artur manda extrato.'); }, 300);
  if (q.get('c')) return entrar(q.get('c'));
  const bb = $('#busca'); if (bb) bb.onclick = () => abrirBusca();
  ls.set('ult_mes', MES);
  if (COD) { S = ls.get('s_' + MES, null); render(); carregar(); }
  else render();
})();
