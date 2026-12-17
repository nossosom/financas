// Finanças da Casa · folha de detalhes, aviso, dados do servidor e entrar (parte do app; as partes dividem as mesmas variáveis globais)
'use strict';
// ---------- folha de detalhes ----------
let FOLHA = null;
function folha(html, aoAbrir) {
  const s = $('#sheet');
  if (!ABRINDO && !FOLHA) { PILHA = []; CUR = null; }
  else if (!ABRINDO) CUR = null;
  s.innerHTML = '<div class="grab" aria-hidden="true"></div>' + (PILHA.length ? '<button class="shb" id="shVolta"><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7"/></svg>Voltar</button>' : '') + html;
  s.classList.add('on'); $('#sheetBg').classList.add('on');
  if (!FOLHA) history.pushState({ f: 1 }, '');
  FOLHA = s; s.scrollTop = 0;
  aoAbrir && aoAbrir(s);
  ligarToques(s, true);
  const sv = s.querySelector('#shVolta'); if (sv) sv.onclick = voltarFolha;
  setTimeout(() => { const f = s.querySelector('[autofocus]'); if (f) f.focus(); else s.querySelector('h2')?.setAttribute('tabindex', '-1'), s.querySelector('h2')?.focus({ preventScroll: true }); }, 60);
  return s;
}
function fecharFolha(volta) {
  if (!FOLHA) return false;
  $('#sheet').classList.remove('on'); $('#sheetBg').classList.remove('on'); FOLHA = null; PILHA = []; CUR = null;
  if (volta) { VOLTANDO = true; history.back(); }
  return true;
}
$('#sheetBg').onclick = () => fecharFolha(true);
addEventListener('keydown', e => { if (e.key === 'Escape') fecharFolha(true); });

function opcoesConta(sel) {
  const nomes = [...new Set([...(S.saldos || []).filter(s => s.pagavel).map(s => s.conta), 'C6 Empresas', 'C6 pessoal', 'BB conta corrente', 'Cartão'])];
  if (sel && !nomes.includes(sel)) nomes.push(sel);
  return nomes.map(n => '<button type="button" data-de="' + esc(n) + '" class="' + (n === sel ? 'on' : '') + '">' + esc(n) + '</button>').join('');
}

function abrirConta(id, pedirValor) {
  const l = acharL(id); if (!l) return;
  const c = contaDe(l), p = pixDe(l), pago = l.status === 'pago';
  const pode = admin() || minha(l);
  const h = hoje();
  let html = '<h2 id="shT">' + esc(l.nome) + '</h2>' +
    '<div class="meta">' + (pago ? 'Paga em ' + ddmm(l.pago_em) + (l.pago_por ? ' por ' + esc(l.pago_por) : '') + (l.pago_de ? ' · ' + esc(l.pago_de) : '') : 'Vence ' + diaSem(l.vencimento) + ', ' + ddmm(l.vencimento) + ' · ' + quando(l.vencimento)) + ' · ' + esc(l.quem) + '</div>' +
    '<div class="bigv">' + brl(pago ? (l.valor_pago ?? l.valor) : l.valor) + '</div>';
  if (l.obs) html += '<p class="mu" style="margin:0 0 8px">' + esc(l.obs) + '</p>';
  if (!pago && p) html += '<div class="card2"><div class="l">Chave Pix' + (p.tipo ? ' · ' + esc(p.tipo) : '') + '</div><div class="k">' + esc(p.chave) + '</div>' + (p.nome || p.banco ? '<div class="mu" style="font-size:.88rem;margin-top:2px">' + esc([p.nome, p.banco].filter(Boolean).join(' · ')) + '</div>' : '') +
    '<button class="btn" id="cpPix"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>Copiar chave Pix</button></div>';
  else if (!pago && c && (c.como_pagar || c.pix_tipo)) html += '<div class="card2"><div class="l">Como pagar</div><div>' + esc(c.como_pagar || '') + '</div>' + (c.pix_tipo && !c.pix_chave ? '<div class="mu" style="font-size:.88rem;margin-top:4px">A chave Pix (' + esc(c.pix_tipo) + ') ainda não está no app.' + (pode ? ' Toque em Editar a conta fixa para cadastrar.' : '') + '</div>' : '') + '</div>';
  if (pode && !pago) {
    const de = pagoDePadrao(l);
    html += '<div class="sec" style="margin:16px 0 4px"><span>Marcar como paga</span></div>' +
      '<div class="row2"><label class="f"><span>Valor pago</span><input id="pV" inputmode="decimal" value="' + (l.valor !== null && l.valor !== undefined ? String(Number(l.valor).toFixed(2)).replace('.', ',') : '') + '"' + (pedirValor ? ' autofocus' : '') + ' placeholder="0,00"></label>' +
      '<label class="f"><span>Data</span><input id="pD" type="date" value="' + h + '"></label></div>' +
      '<div class="f"><span>Saiu de qual conta</span><div class="opts" id="pDe">' + opcoesConta(de) + '</div></div>' +
      '<button class="btn ok" id="pOk"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>Paguei</button>';
  }
  if (pode && pago) html += '<button class="btn sec2" id="pDesf">Desfazer: não foi paga</button>';
  if (pode) {
    html += '<div class="btns" style="margin-top:6px"><button class="btn sec2" id="lEd">Editar este mês</button>' + (c ? '<button class="btn sec2" id="lFixa">Editar conta fixa</button>' : '<button class="btn sec2" id="lFixaN">Repetir todo mês</button>') + '</div>';
    html += '<button class="btn lnk" id="lDel">' + (l.status === 'conferir' ? 'Tirar da lista (não era devida)' : 'Tirar deste mês') + '</button>';
  }
  folha(html, s => {
    const cp = s.querySelector('#cpPix'); if (cp) cp.onclick = () => copiarPixDe(l.id, cp);
    let deSel = pagoDePadrao(l);
    s.querySelectorAll('[data-de]').forEach(b => b.onclick = () => { deSel = b.dataset.de; s.querySelectorAll('[data-de]').forEach(x => x.classList.toggle('on', x === b)); });
    const ok = s.querySelector('#pOk'); if (ok) ok.onclick = () => {
      const v = numBR(s.querySelector('#pV').value);
      if (v === null) { s.querySelector('#pV').focus(); toast('Escreva o valor pago.'); return; }
      const d = { id: l.id, valor_pago: v, pago_em: s.querySelector('#pD').value || h, pago_de: deSel };
      fecharFolha(true);
      const btn = document.querySelector('[data-paga="' + l.id + '"]');
      setTimeout(() => marcarPago(l, d, btn), 120);
    };
    const df = s.querySelector('#pDesf'); if (df) df.onclick = () => { fecharFolha(true); desfazer(l.id, null); };
    const ed = s.querySelector('#lEd'); if (ed) ed.onclick = () => editarLanc(l);
    const fx = s.querySelector('#lFixa'); if (fx) fx.onclick = () => editarFixa(c.id);
    const fn = s.querySelector('#lFixaN'); if (fn) fn.onclick = () => editarFixa(null, { nome: l.nome, dia: Number(l.vencimento.slice(8, 10)), valor: l.valor, quem: l.quem });
    const dl = s.querySelector('#lDel'); if (dl) dl.onclick = async () => {
      fecharFolha(true); l.apagado = true; salvarCache(); trocar(render);
      toast('Tirei ' + l.nome + ' de ' + nomeMes(l.mes) + '.', 'Desfazer', () => { l.apagado = false; salvarCache(); render(); enviar('lanc_apagar', { id: l.id, voltar: true }); });
      enviar('lanc_apagar', { id: l.id });
    };
  });
}
function numBR(t) {
  t = String(t || '').trim(); if (!t) return null;
  t = t.replace(/[^\d,.-]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  const n = Number(t); return Number.isFinite(n) ? n : null;
}
const valBR = v => v === null || v === undefined ? '' : Number(v).toFixed(2).replace('.', ',');

function editarLanc(l) {
  const novo = !l;
  l = l || { nome: '', vencimento: MES === mesDe(hoje()) ? hoje() : MES + '-10', valor: null, quem: eu()?.quem, obs: '' };
  const html = '<h2 id="shT">' + (novo ? 'Conta só deste mês' : 'Editar ' + esc(l.nome)) + '</h2>' +
    (novo ? '<p class="meta">Para conta que se repete, use Contas fixas.</p>' : '<p class="meta">Muda só ' + esc(nomeMes(l.mes)) + '.</p>') +
    '<label class="f"><span>Nome</span><input id="eN" value="' + esc(l.nome) + '" autocomplete="off"' + (novo ? ' autofocus' : '') + ' placeholder="Ex.: IPVA, dentista, presente"></label>' +
    '<div class="row2"><label class="f"><span>Valor</span><input id="eV" inputmode="decimal" value="' + valBR(l.valor) + '" placeholder="0,00"></label>' +
    '<label class="f"><span>Vence em</span><input id="eD" type="date" value="' + esc(l.vencimento) + '"></label></div>' +
    (admin() ? '<div class="f"><span>Quem paga</span><div class="opts" id="eQ">' + ['Artur', 'Thassia'].map(q => '<button type="button" data-q="' + q + '" class="' + (q === l.quem ? 'on' : '') + '">' + q + '</button>').join('') + '</div></div>' : '') +
    '<label class="f"><span>Observação</span><input id="eO" value="' + esc(l.obs || '') + '" placeholder="Opcional"></label>' +
    '<button class="btn" id="eOk">Salvar</button>';
  folha(html, s => {
    let q = l.quem;
    s.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { q = b.dataset.q; s.querySelectorAll('[data-q]').forEach(x => x.classList.toggle('on', x === b)); });
    s.querySelector('#eOk').onclick = async ev => {
      const d = { nome: s.querySelector('#eN').value.trim(), valor: numBR(s.querySelector('#eV').value), vencimento: s.querySelector('#eD').value, obs: s.querySelector('#eO').value.trim(), quem: q };
      if (!d.nome) { s.querySelector('#eN').focus(); toast('Dê um nome para a conta.'); return; }
      if (!d.vencimento) { toast('Escolha o vencimento.'); return; }
      if (!novo) d.id = l.id;
      ev.target.disabled = true; ev.target.innerHTML = '<span class="spin"></span> Salvando…';
      try { await api('lanc_salvar', { d }); fecharFolha(true); toast(novo ? 'Conta lançada.' : 'Salvo.'); await carregar(); }
      catch (e) { ev.target.disabled = false; ev.target.textContent = 'Salvar'; toast(e.servidor ? e.message : 'Sem internet. Tente de novo.'); }
    };
  });
}

function editarFixa(id, pre) {
  const c = id ? (S.contas || []).find(x => x.id === id) : { nome: '', dia: 10, valor: null, variavel: false, quem: eu()?.quem || 'Artur', forma: 'pix', ...(pre || {}) };
  if (!c) return;
  const pode = admin() || c.quem === eu()?.quem;
  const FORMAS = [['pix', 'Pix'], ['boleto', 'Boleto'], ['debito', 'Débito automático'], ['cartao', 'Cartão']];
  const html = '<h2 id="shT">' + (id ? esc(c.nome) : 'Nova conta fixa') + '</h2><p class="meta">' + (id ? 'Vale para este mês e os próximos que ainda não foram pagos.' : 'Aparece todo mês em Pagar.') + '</p>' +
    '<label class="f"><span>Nome</span><input id="cN" value="' + esc(c.nome) + '"' + (id ? '' : ' autofocus') + ' autocomplete="off"></label>' +
    '<div class="row2"><label class="f"><span>Dia do vencimento</span><input id="cD" type="number" inputmode="numeric" min="1" max="31" value="' + (c.dia ?? '') + '"></label>' +
    '<label class="f"><span>Valor</span><input id="cV" inputmode="decimal" value="' + valBR(c.valor) + '" placeholder="varia"></label></div>' +
    '<label class="chk"><input type="checkbox" id="cVar"' + (c.variavel ? ' checked' : '') + '> O valor muda todo mês</label>' +
    (admin() ? '<div class="f"><span>Quem paga</span><div class="opts" id="cQ">' + ['Artur', 'Thassia'].map(q => '<button type="button" data-q="' + q + '" class="' + (q === c.quem ? 'on' : '') + '">' + q + '</button>').join('') + '</div></div>' : '') +
    '<div class="f"><span>Como paga</span><div class="opts" id="cF">' + FORMAS.map(([k, t]) => '<button type="button" data-fm="' + k + '" class="' + (k === c.forma ? 'on' : '') + '">' + t + '</button>').join('') + '</div></div>' +
    '<div id="cPix"' + (c.forma === 'pix' ? '' : ' class="hide"') + '>' +
      '<div class="row2"><label class="f"><span>Tipo da chave</span><select id="cPT">' + ['', 'Celular', 'CPF', 'CNPJ', 'E-mail', 'Aleatória'].map(t => '<option' + (t === (c.pix_tipo || '') ? ' selected' : '') + '>' + t + '</option>').join('') + '</select></label>' +
      '<label class="f"><span>Banco de quem recebe</span><input id="cPB" value="' + esc(c.pix_banco || '') + '"></label></div>' +
      '<label class="f"><span>Chave Pix</span><input id="cPC" value="' + esc(c.pix_chave || '') + '" autocomplete="off" inputmode="text"></label>' +
      '<label class="f"><span>Nome de quem recebe</span><input id="cPN" value="' + esc(c.pix_nome || '') + '" autocomplete="off"></label>' +
    '</div>' +
    '<label class="f"><span>Como pagar (lembrete)</span><input id="cCP" value="' + esc(c.como_pagar || '') + '" placeholder="Ex.: boleto no app do banco"></label>' +
    (pode ? '<button class="btn" id="cOk">Salvar</button>' + (id ? '<button class="btn lnk" id="cDel">Parar de cobrar esta conta</button>' : '') : '<p class="mu">Só o Artur muda esta conta.</p>');
  folha(html, s => {
    let q = c.quem, fm = c.forma;
    s.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { q = b.dataset.q; s.querySelectorAll('[data-q]').forEach(x => x.classList.toggle('on', x === b)); });
    s.querySelectorAll('[data-fm]').forEach(b => b.onclick = () => { fm = b.dataset.fm; s.querySelectorAll('[data-fm]').forEach(x => x.classList.toggle('on', x === b)); s.querySelector('#cPix').classList.toggle('hide', fm !== 'pix'); });
    if (!pode) s.querySelectorAll('input,select,.opts button').forEach(x => x.disabled = true);
    const ok = s.querySelector('#cOk'); if (ok) ok.onclick = async () => {
      const d = { nome: s.querySelector('#cN').value.trim(), dia: s.querySelector('#cD').value, valor: numBR(s.querySelector('#cV').value), variavel: s.querySelector('#cVar').checked, quem: q, forma: fm,
        pix_tipo: s.querySelector('#cPT').value, pix_banco: s.querySelector('#cPB').value.trim(), pix_chave: s.querySelector('#cPC').value.trim(), pix_nome: s.querySelector('#cPN').value.trim(), como_pagar: s.querySelector('#cCP').value.trim() };
      if (!d.nome) { s.querySelector('#cN').focus(); toast('Dê um nome para a conta.'); return; }
      if (id) d.id = id;
      ok.disabled = true; ok.innerHTML = '<span class="spin"></span> Salvando…';
      try { await api('conta_salvar', { d }); fecharFolha(true); toast('Conta fixa salva.'); await carregar(); }
      catch (e) { ok.disabled = false; ok.textContent = 'Salvar'; toast(e.servidor ? e.message : 'Sem internet. Tente de novo.'); }
    };
    const del = s.querySelector('#cDel'); if (del) del.onclick = async () => {
      if (!confirm('Parar de cobrar "' + c.nome + '"? Ela some dos próximos meses. O mês atual fica como está.')) return;
      try { await api('conta_apagar', { id }); fecharFolha(true); toast('Não vai mais aparecer nos próximos meses.'); await carregar(); }
      catch (e) { toast(e.servidor ? e.message : 'Sem internet. Tente de novo.'); }
    };
  });
}

function editarSaldo(conta) {
  const s0 = (S.saldos || []).find(s => s.conta === conta); if (!s0) return;
  const est = saldoEstimado(s0), pd = pagosDepoisDe(s0);
  const html = '<h2 id="shT">' + esc(conta) + '</h2><p class="meta">' + (s0.saldo === null ? 'Ainda sem saldo.' : 'Extrato de ' + ddmm(s0.data) + ': ' + brl(s0.saldo)) + '</p>' +
    (pd.length ? '<div class="card2"><div class="l">Pago depois do extrato</div>' + pd.map(p => '<div style="display:flex;gap:8px;margin-top:4px"><span style="flex:1;min-width:0">' + esc(p.nome) + ' <span class="mu">' + ddmm(p.pago_em) + '</span></span><b class="num">−' + brl(p.valor_pago) + '</b></div>').join('') + '<div style="display:flex;margin-top:8px;padding-top:8px;border-top:1px solid var(--ln)"><span style="flex:1">Saldo estimado hoje</span><b class="num">' + brl(est) + '</b></div></div>' : '') +
    '<div class="row2"><label class="f"><span>Saldo agora</span><input id="sV" inputmode="decimal" value="" placeholder="' + (est !== null ? valBR(est) : '0,00') + '" autofocus></label>' +
    '<label class="f"><span>Data</span><input id="sD" type="date" value="' + hoje() + '"></label></div>' +
    '<p class="mu" style="font-size:.84rem;margin:0">Use sinal de menos para saldo negativo: −702,27.</p>' +
    '<button class="btn" id="sOk">Atualizar saldo</button>';
  folha(html, s => {
    s.querySelector('#sOk').onclick = async ev => {
      const raw = s.querySelector('#sV').value.replace('−', '-');
      const v = numBR(raw); if (v === null) { s.querySelector('#sV').focus(); toast('Escreva o saldo.'); return; }
      ev.target.disabled = true; ev.target.innerHTML = '<span class="spin"></span> Salvando…';
      try { await api('saldo_salvar', { conta, saldo: v, data: s.querySelector('#sD').value }); fecharFolha(true); toast('Saldo atualizado.'); await carregar(); }
      catch (e) { ev.target.disabled = false; ev.target.textContent = 'Atualizar saldo'; toast(e.servidor ? e.message : 'Sem internet. Tente de novo.'); }
    };
  });
}

const ACAO_TX = { pagar: 'marcou como paga', desfazer: 'desfez o pagamento de', lanc_salvar: 'salvou', lanc_apagar: 'tirou do mês', conta_salvar: 'mudou a conta fixa', conta_apagar: 'parou de cobrar', saldo_salvar: 'atualizou o saldo de', config_salvar: 'mudou quem vê o saldo', banco_salvar: 'guardou agência e conta de', tarefa_aplicar: 'atualizou pelo extrato', extrato_aplicar: 'salvou o extrato', extrato_desfazer: 'desfez o extrato', mov_salvar: 'salvou o movimento', mov_apagar: 'apagou um movimento', rel_salvar: 'mudou' };
async function historico() {
  try {
    const r = await api('historico');
    const el = $('#hist'); if (!el) return;
    el.innerHTML = (r.log || []).slice(0, 25).map(x => {
      const d = x.detalhe || {};
      const nm = d.nome || d.conta || '';
      const dt = new Date(x.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      const abre = d.id && acharL(d.id);
      return '<' + (abre ? 'button data-lanc="' + esc(d.id) + '"' : 'div') + ' class="log' + (abre ? ' tq' : '') + '"><span class="tx"><b>' + esc(x.por) + '</b> ' + esc(ACAO_TX[x.acao] || x.acao) + (nm ? ' <b>' + esc(nm) + '</b>' : '') + '<span class="mu">' + esc(dt) + '</span></span>' + (abre ? CHEV : '') + '</' + (abre ? 'button' : 'div') + '>';
    }).join('') || '<div class="log mu">Nada mudou ainda pelo app.</div>';
    ligarToques(el, false);
  } catch (e) { const el = $('#hist'); if (el) el.innerHTML = '<div class="log mu">Não consegui carregar agora.</div>'; }
}

// ---------- aviso ----------
let TT = 0;
function toast(msg, acao, fn) {
  const t = $('#toast');
  t.innerHTML = '<span>' + esc(msg) + '</span>' + (acao ? '<button>' + esc(acao) + '</button>' : '');
  if (acao) t.querySelector('button').onclick = () => { t.classList.remove('on'); fn(); };
  t.classList.add('on'); clearTimeout(TT); TT = setTimeout(() => t.classList.remove('on'), acao ? 5200 : 2800);
}

// ---------- dados ----------
function salvarCache() { if (S) ls.set('s_' + MES, S); }
async function carregar(forcar) {
  if (!COD) return;
  if (OPS.length) await esvaziar();
  try {
    const r = await api('estado', { mes: MES });
    if (r.mes !== MES) return; // trocou de mês enquanto carregava
    S = r; VER = r.ver; ls.set('eu', r.eu); salvarCache();
    trocar(render);
    if (VIEW === 'resumo') carregarRel();
  } catch (e) {
    if (!S) { const c = ls.get('s_' + MES, null); if (c) { S = c; render(); } }
    if (forcar || !S) toast(e.servidor ? e.message : 'Sem internet. Mostrando o que estava guardado.');
  }
}
async function vigiar() {
  if (!COD || document.hidden) return;
  if (OPS.length) return esvaziar();
  try { const r = await api('ver'); if (r.ver && r.ver !== VER) carregar(); } catch (e) {}
}
setInterval(vigiar, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) { if (mesDe(hoje()) > MES && MES === ls.get('ult_mes', MES)) MES = mesDe(hoje()); carregar(); } });
addEventListener('online', esvaziar);

function irMes(n) {
  MES = n === 0 ? mesDe(hoje()) : somaMes(MES, n);
  ls.set('ult_mes', MES);
  const c = ls.get('s_' + MES, null);
  S = c ? c : (S ? { ...S, lanc: [], mes: MES } : null);
  if (!c) S = null;
  trocar(render); carregar();
}
$('#mAnt').onclick = () => irMes(-1);
$('#mProx').onclick = () => irMes(1);
$('#mTit').onclick = () => { if (MES !== mesDe(hoje())) irMes(0); };
$('#fab').onclick = () => editarLanc(null);
// botão + Conta vira só o ícone enquanto desce a lista (não cobre o Paguei) e volta ao subir
{ let yA = 0, pend = false; addEventListener('scroll', () => { if (pend) return; pend = true; requestAnimationFrame(() => { const y = scrollY, f = $('#fab'); if (y > yA + 6 && y > 80) f.classList.add('mini'); else if (y < yA - 6 || y <= 80) f.classList.remove('mini'); yA = y; pend = false; }); }, { passive: true }); }
document.querySelectorAll('nav button').forEach(b => b.onclick = () => ir(b.dataset.v));

// ---------- entrar ----------
async function entrar(c) {
  c = String(c || '').trim(); if (!c) { $('#lerr').textContent = 'Digite o seu código.'; return; }
  $('#lerr').textContent = ''; const b = $('#entrar'); b.disabled = true; b.innerHTML = '<span class="spin"></span> Entrando…';
  try {
    const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao: 'login', codigo: c }) }).then(r => r.json());
    if (r.erro) throw new Error(r.erro);
    COD = c; ls.set('cod', c); ls.set('eu', r.eu); ls.set('saiu', false);
    FILTRO = ls.get('filtro', 'minhas');
    render(); await carregar();
  } catch (e) { $('#lerr').textContent = e.message === 'Failed to fetch' ? 'Sem internet. Tente de novo.' : e.message; }
  b.disabled = false; b.textContent = 'Entrar';
}
function sair(manual) { if (manual) ls.set('saiu', true); COD = ''; S = null; OPS = []; ls.set('cod', ''); ls.set('ops', []); ls.set('eu', null); for (const k of Object.keys(localStorage)) if (k.startsWith('fin_s_')) localStorage.removeItem(k); render(); }
$('#entrar').onclick = () => entrar($('#cod').value);
$('#cod').onkeydown = e => { if (e.key === 'Enter') entrar($('#cod').value); };
addEventListener('beforeinstallprompt', e => { e.preventDefault(); window._bip = e; });

