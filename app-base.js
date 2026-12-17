// Finanças da Casa · app do Artur e da Thassia. Primeira parte: base, estado, telas e ações (as outras partes app-*.js vêm depois, na ordem do index.html)
'use strict';
const API = 'https://axbpgfktzmjtlntdhape.supabase.co/functions/v1/financas';
const VERSAO = 13;
const $ = (s, e = document) => e.querySelector(s);
const ls = {
  get: (k, d) => { try { const v = localStorage.getItem('fin_' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set: (k, v) => { try { localStorage.setItem('fin_' + k, JSON.stringify(v)); } catch (e) {} },
};
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl = v => (v === null || v === undefined || v === '' || isNaN(Number(v))) ? '—' : BRL.format(Number(v)).replace('-', '−');
const PL = new Intl.PluralRules('pt-BR');
const plural = (n, um, varios) => n + ' ' + (PL.select(n) === 'one' ? um : varios);
const SEM = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const vib = n => { try { navigator.vibrate && navigator.vibrate(n); } catch (e) {} };
const reduz = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- datas (fuso de Brasília) ----------
function hoje() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()); }
const mesDe = d => String(d).slice(0, 7);
function somaMes(m, n) { const [a, b] = m.split('-').map(Number); const d = new Date(Date.UTC(a, b - 1 + n, 1)); return d.toISOString().slice(0, 7); }
function somaDias(d, n) { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); }
const diaSem = d => SEM[new Date(d + 'T12:00:00Z').getUTCDay()];
const ddmm = d => d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '';
const nomeMes = m => MESES[Number(m.slice(5, 7)) - 1] + (m.slice(0, 4) !== hoje().slice(0, 4) ? ' ' + m.slice(0, 4) : '');
function quando(d) {
  const h = hoje(); if (!d) return '';
  if (d === h) return 'hoje';
  if (d === somaDias(h, 1)) return 'amanhã';
  if (d === somaDias(h, -1)) return 'ontem';
  const dif = Math.round((new Date(d) - new Date(h)) / 864e5);
  if (dif < 0) return 'há ' + plural(-dif, 'dia', 'dias');
  if (dif <= 7) return 'em ' + plural(dif, 'dia', 'dias');
  return 'dia ' + Number(d.slice(8, 10));
}

// ---------- estado ----------
let COD = ls.get('cod', '');
let S = null;               // resposta do servidor para o mês aberto
let MES = mesDe(hoje());
let VIEW = 'pagar';
let FILTRO = ls.get('filtro', 'minhas');
let OPS = ls.get('ops', []); // fila de ações feitas sem internet
let VER = 0, ABRIU = false, ULT_PAGO_DE = ls.get('pago_de', 'C6 Empresas');
// mesmo código do app Mercado (mesmo endereço nossosom.github.io): entra sozinho
if (!COD && !ls.get('saiu', false)) { try { const m = JSON.parse(localStorage.getItem('mc_cod') || '""'); if (m) COD = m; } catch (e) {} }

async function api(acao, d = {}) {
  const r = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ acao, codigo: COD, ...d }) });
  const j = await r.json().catch(() => ({ erro: 'Sem resposta do servidor' }));
  if (j.sair) { sair(); throw new Error(j.erro); }
  if (j.erro) { const e = new Error(j.erro); e.servidor = true; throw e; }
  return j;
}

// ---------- contas e saldo ----------
const eu = () => S?.eu || ls.get('eu', null);
const admin = () => eu()?.papel === 'admin';
const minha = l => l.quem === eu()?.quem;
const ehCartao = l => /cart/i.test(l.forma || '');
const ehDebito = l => /d[eé]bito/i.test(l.forma || '') || /d[eé]bito/i.test(l.como_pagar || '');
function contaDe(l) { return (S?.contas || []).find(c => c.id === l.conta_id) || null; }
function pixDe(l) {
  const c = contaDe(l); if (!c || !c.pix_chave) return null;
  return { chave: c.pix_chave, tipo: c.pix_tipo, banco: c.pix_banco, nome: c.pix_nome };
}
function copiaPix(chave, tipo) {
  // celular e CPF vão só com números (o C6 aceita assim); e-mail e chave aleatória vão como estão
  const t = /cel|tel|cpf|cnpj/i.test(tipo || '') || /^[\d\s().\-/+]+$/.test(chave) ? chave.replace(/\D/g, '') : chave.trim();
  return t;
}
async function copiar(txt) {
  try { await navigator.clipboard.writeText(txt); return true; }
  catch (e) { const t = document.createElement('textarea'); t.value = txt; t.style.position = 'fixed'; t.style.opacity = '0'; document.body.appendChild(t); t.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (_) {} t.remove(); return ok; }
}
function saldoEstimado(s) {
  if (s.saldo === null || s.saldo === undefined) return null;
  const pagos = (S?.pagos_depois || []).filter(p => p.pago_de === s.conta && s.data && p.pago_em > s.data);
  return Number(s.saldo) - pagos.reduce((a, p) => a + Number(p.valor_pago || 0), 0);
}
function pagosDepoisDe(s) { return (S?.pagos_depois || []).filter(p => p.pago_de === s.conta && s.data && p.pago_em > s.data); }

function itensVisiveis() {
  const h = hoje();
  return (S?.lanc || []).filter(l => !l.apagado)
    .filter(l => l.mes === MES || l.status === 'conferir' || (l.status === 'aberto' && l.vencimento < h))
    .filter(l => FILTRO === 'todas' || minha(l));
}

// ---------- telas ----------
function render() {
  if (!COD) { $('#login').classList.remove('hide'); $('#app').classList.add('hide'); return; }
  $('#login').classList.add('hide'); $('#app').classList.remove('hide');
  const atual = mesDe(hoje());
  $('#mTit').innerHTML = esc(nomeMes(MES)) + (MES !== atual ? '<small>toque para voltar a ' + esc(MESES[Number(atual.slice(5, 7)) - 1]) + '</small>' : '');
  $('#mAnt').disabled = MES <= '2026-11';
  $('#mProx').disabled = MES >= somaMes(atual, 2);
  $('#mAnt').style.opacity = $('#mAnt').disabled ? .35 : 1; $('#mProx').style.opacity = $('#mProx').disabled ? .35 : 1;
  const temSaldo = !!(S && S.saldos);
  $('#nSaldo').classList.toggle('hide', S ? !temSaldo : !admin());
  document.querySelectorAll('nav button').forEach(b => { b.classList.toggle('on', b.dataset.v === VIEW); b.setAttribute('aria-current', b.dataset.v === VIEW ? 'page' : 'false'); });
  $('#nResumo').classList.toggle('hide', !admin());
  $('#fab').classList.toggle('hide', VIEW !== 'pagar');
  $('.top').style.display = (VIEW === 'pagar' || VIEW === 'resumo') ? '' : 'none';
  const off = $('#off');
  if (OPS.length) { off.textContent = 'Sem internet: ' + plural(OPS.length, 'mudança vai', 'mudanças vão') + ' para o servidor quando a conexão voltar.'; off.classList.remove('hide'); }
  else off.classList.add('hide');
  const nv = [...document.querySelectorAll('nav button')].filter(b => !b.classList.contains('hide')).length;
  $('#nav').classList.toggle('apertado', nv >= 6);
  document.body.classList.toggle('vmerc', VIEW === 'mercado');
  $('#mcw').hidden = VIEW !== 'mercado';
  if (VIEW === 'mercado') { abrirMercado(); $('#main').innerHTML = ''; return; }
  const m = $('#main');
  if (!S) { m.innerHTML = esqueleto(); return; }
  if (VIEW === 'resumo' && !admin()) VIEW = 'pagar';
  m.innerHTML = VIEW === 'pagar' ? voltaDoBanco() + telaPagar() : VIEW === 'resumo' ? telaResumo() : VIEW === 'saldo' ? telaSaldo() : VIEW === 'fixas' ? telaFixas() : telaMais();
  ligar();
  if (!ABRIU) { contarNumeros(m); m.classList.add('intro'); [...m.children].forEach((c, i) => c.style.setProperty('--i', i)); ABRIU = true; setTimeout(() => m.classList.remove('intro'), 900); }
}
// aba Mercado: a mesma lista do app Mercado (mesmos dados), aberta aqui dentro.
// Só existe no Finanças, que só o Artur e a Thassia acessam; o app Mercado das meninas não muda.
function abrirMercado() {
  const f = $('#mcf');
  if (f.getAttribute('src')) return;
  try { if (!JSON.parse(localStorage.getItem('mc_cod') || '""') && COD) localStorage.setItem('mc_cod', JSON.stringify(COD)); } catch (e) {}
  f.src = '../mercado/?embed=1';
}
function medirNav() { document.documentElement.style.setProperty('--navh', $('#nav').offsetHeight + 'px'); }
addEventListener('resize', medirNav);
if (window.ResizeObserver) new ResizeObserver(medirNav).observe(document.querySelector('nav'));
function esqueleto() {
  return '<div class="hero"><div class="sk" style="height:14px;width:40%"></div><div class="sk" style="height:38px;width:65%;margin:10px 0"></div><div class="sk" style="height:8px"></div></div>' +
    '<div class="box">' + [1, 2, 3, 4].map(() => '<div class="it"><div class="dt sk"></div><div class="tx"><div class="sk" style="height:14px;width:70%"></div><div class="sk" style="height:11px;width:40%;margin-top:8px"></div></div></div>').join('') + '</div>';
}

function linha(l) {
  const h = hoje();
  const pago = l.status === 'pago';
  const cls = pago ? 'pg' : l.status === 'conferir' ? '' : l.vencimento < h ? 'atr' : l.vencimento === h ? 'hj' : '';
  const pix = !pago && pixDe(l);
  const subs = [];
  if (pago) subs.push('<span class="tag ok">paga ' + esc(ddmm(l.pago_em)) + (l.pago_de && l.pago_de !== 'Cartão' ? ' · ' + esc(l.pago_de) : '') + '</span>');
  else if (l.status === 'conferir') subs.push('<span class="tag am">sem comprovante</span>');
  else if (cls === 'atr') subs.push('<span class="tag rd">venceu ' + esc(quando(l.vencimento)) + '</span>');
  else if (cls === 'hj') subs.push('<span class="tag am">vence hoje</span>');
  else subs.push('<span>' + esc(quando(l.vencimento)) + '</span>');
  if (!pago) {
    if (ehCartao(l)) subs.push('<span>no cartão</span>');
    else if (ehDebito(l)) subs.push('<span>débito automático</span>');
    else if (/boleto/i.test(l.forma || '')) subs.push('<span>boleto</span>');
  }

  if (l.valor === null || l.valor === undefined) subs.push('<span class="tag am">sem valor</span>');
  const valor = pago ? (l.valor_pago ?? l.valor) : l.valor;
  const podeAgir = admin() || minha(l);
  return '<div class="it ' + cls + '" data-id="' + l.id + '">' +
    '<button class="main" data-abre="' + l.id + '" aria-label="' + esc(l.nome) + ', abrir detalhes">' +
      '<span class="dt" aria-hidden="true"><b>' + Number(l.vencimento.slice(8, 10)) + '</b><small>' + (l.mes !== MES && !pago ? esc(MESES[Number(l.mes.slice(5, 7)) - 1].slice(0, 3)) : diaSem(l.vencimento)) + '</small></span>' +
      '<span class="tx"><span class="nm">' + esc(l.nome) + '</span><span class="sub">' + subs.join('') + '</span></span>' +
    '</button>' +
    '<div class="dir"><span class="v">' + brl(valor) + '</span>' +
      (!pago && podeAgir ? '<button class="pg-b" data-paga="' + l.id + '">Paguei</button>' : '') +
    '</div>' +
    (pago ? '' : pix ? pixLinha(l, pix) : semChaveLinha(l)) +
  '</div>';
}
function grupo(tit, itens, cls = '', total = true, chave = '', id = '') {
  if (!itens.length) return '';
  const soma = itens.reduce((a, l) => a + Number((l.status === 'pago' ? (l.valor_pago ?? l.valor) : l.valor) || 0), 0);
  const k = slug((chave || '') + '-' + tit), f = FECH.has(k);
  return '<button class="sec tgl ' + cls + '" data-tg="' + k + '"' + (id ? ' data-ali="' + id + '"' : '') + ' aria-expanded="' + !f + '"><svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg><span>' + esc(tit) + '</span><span class="ct">' + plural(itens.length, 'conta', 'contas') + (total ? ' · ' + brl(soma) : '') + '</span></button>' +
    '<div class="box' + (f ? ' fechado' : '') + '">' + itens.map(linha).join('') + '</div>';
}
function telaPagar() {
  const h = hoje();
  const todos = itensVisiveis();
  const abertos = todos.filter(l => l.status === 'aberto').sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.nome.localeCompare(b.nome));
  const atr = abertos.filter(l => l.vencimento < h);
  const hj = abertos.filter(l => l.vencimento === h);
  const sem = abertos.filter(l => l.vencimento > h && l.vencimento <= somaDias(h, 7));
  const dep = abertos.filter(l => l.vencimento > somaDias(h, 7));
  const conf = todos.filter(l => l.status === 'conferir');
  const pagas = todos.filter(l => l.status === 'pago' && l.mes === MES).sort((a, b) => (b.pago_em || '').localeCompare(a.pago_em || ''));
  const falta = abertos.reduce((a, l) => a + Number(l.valor || 0), 0);
  const semValor = abertos.filter(l => l.valor === null || l.valor === undefined).length;
  const noCartao = abertos.filter(ehCartao).reduce((a, l) => a + Number(l.valor || 0), 0);
  const pago = pagas.reduce((a, l) => a + Number(l.valor_pago ?? l.valor ?? 0), 0);
  const tot = falta + pago;
  const pct = tot ? Math.round(pago / tot * 100) : 0;
  const atual = MES === mesDe(h);
  const futuro = MES > mesDe(h);
  let hero = '<section class="hero" aria-label="Resumo de ' + esc(nomeMes(MES)) + '"><div class="hgrid">' +
    '<button class="hb" data-det="' + (abertos.length ? 'falta' : 'pagas') + '"><span class="rot">' + (futuro ? 'Previsto para ' + esc(nomeMes(MES)) : abertos.length ? 'Falta pagar' : 'Tudo pago') + CHEV + '</span>' +
    '<span class="big" data-n="' + (abertos.length ? falta : pago) + '">' + (abertos.length ? brl(falta) : brl(pago)) + '</span>' +
    '<span class="lin">' + (abertos.length ? plural(abertos.length, 'conta', 'contas') + (noCartao ? ' · ' + brl(noCartao) + ' no cartão' : '') + (semValor ? ' · ' + plural(semValor, 'sem valor', 'sem valor') : '') : 'Nenhuma conta em aberto neste mês.') + '</span></button>' +
    (tot && !futuro ? '<button class="ab" data-det="pagas" aria-label="' + pct + '% pago: ' + brl(pago) + ' de ' + brl(tot) + '. Ver as contas pagas">' + anel(pct, 'pago') + '</button>' : '') + '</div>' +
    '';
  if (FILTRO === 'todas' && abertos.length) {
    const porQ = {}; abertos.forEach(l => porQ[l.quem] = (porQ[l.quem] || 0) + Number(l.valor || 0));
    const ks = Object.keys(porQ).sort((x, y) => (y === eu()?.quem) - (x === eu()?.quem));
    if (ks.length > 1) hero += '<div class="divq">' + ks.map(k => '<button data-rola="p-' + slug(k) + '"><small>' + esc(k) + '</small><b>' + brl(porQ[k]) + '</b></button>').join('') + '</div>';
  }
  // uma linha só de atalhos: atrasadas, vence hoje, sobra no fim do mês e extrato
  const ch = [];
  if (atr.length) ch.push('<button class="chip rd" data-rola="g-atr"><b>' + plural(atr.length, 'atrasada', 'atrasadas') + '</b> · ' + brl(soma(atr, l => l.valor)) + '</button>');
  if (hj.length) ch.push('<button class="chip am" data-rola="g-hj"><b>' + plural(hj.length, 'vence hoje', 'vencem hoje') + '</b></button>');
  if (atual && admin()) ch.push('<button class="chip ext" data-extrato="1" aria-label="Enviar extrato do banco">' + ICO_EXT + '<b>Extrato</b></button>');
  if (S.saldos && atual) {
    const sobra = sobraFimMes();
    ch.push('<button class="chip' + (sobra < 0 ? ' rd' : '') + '" data-det="sobra">Sobra no fim do mês <b>' + brl(sobra) + '</b></button>');
  }
  if (ch.length) hero += '<div class="chips">' + ch.join('') + '</div>';
  hero += '</section>';
  const pizza = FILTRO === 'todas' ? pizzaPessoas(todos.filter(l => l.mes === MES && (l.status === 'aberto' || l.status === 'pago'))) : '';
  const podeSeg = abertos.some(l => admin() || minha(l));
  const dica = podeSeg && !ls.get('dica_seg', false) ? '<p class="dica" id="dicaSeg"><span class="dh" aria-hidden="true"></span>Dica: segure o dedo numa conta para marcar como paga.</p>' : '';
  const seg = '<div class="seg" role="tablist"><button role="tab" data-f="minhas" class="' + (FILTRO === 'minhas' ? 'on' : '') + '" aria-selected="' + (FILTRO === 'minhas') + '">Minhas</button><button role="tab" data-f="todas" class="' + (FILTRO === 'todas' ? 'on' : '') + '" aria-selected="' + (FILTRO === 'todas') + '">Da casa toda</button></div>';
  // da casa toda: um bloco para cada pessoa, cada um com o próprio total
  const quemOrdem = [...new Set(todos.map(l => l.quem))].sort((x, y) => (y === eu()?.quem) - (x === eu()?.quem) || String(x).localeCompare(String(y)));
  const separa = FILTRO === 'todas' && quemOrdem.length > 1;
  const corpoDe = q => {
    const so = x => q ? x.filter(l => l.quem === q) : x;
    const pa = so(pagas), cf = so(conf), ab = so(abertos);
    const fq = ab.reduce((t, l) => t + Number(l.valor || 0), 0), pq = pa.reduce((t, l) => t + Number(l.valor_pago ?? l.valor ?? 0), 0);
    let c = '';
    if (q) c += '<div class="pessoa" id="p-' + slug(q) + '"><b>' + esc(q === eu()?.quem ? 'Suas contas' : 'Contas ' + (q === 'Thassia' ? 'da ' : 'do ') + q) + '</b><span>' + (ab.length ? 'falta <b class="num">' + brl(fq) + '</b>' : 'tudo pago') + (pq ? ' · pago ' + brl(pq) : '') + '</span></div>';
    const pr = q || 'eu';
    if (futuro) c += grupo('Contas de ' + nomeMes(MES), ab, '', true, pr);
    else {
      c += grupo('Atrasadas', so(atr), 'rd', true, pr, 'g-atr');
      c += grupo('Vencem hoje', so(hj), 'am', true, pr, 'g-hj');
      c += grupo('Próximos 7 dias', so(sem), '', true, pr);
      c += grupo(atual ? 'Até o fim do mês' : 'Em aberto', so(dep), '', true, pr);
    }
    if (cf.length) c += '<div class="sec am"><span>Conferir se foi paga</span><span class="ct">' + brl(cf.reduce((t, l) => t + Number(l.valor || 0), 0)) + '</span></div><div class="box">' + cf.map(linha).join('') + '</div>';
    if (pa.length) c += '<details class="pagas"' + (ab.length ? '' : ' open') + '><summary><div class="sec"><svg class="chev" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M9 6l6 6-6 6"/></svg><span>Pagas</span><span class="ct">' + plural(pa.length, 'conta', 'contas') + ' · ' + brl(pq) + '</span></div></summary><div class="box">' + pa.map(linha).join('') + '</div></details>';
    return c;
  };
  let corpo = separa ? quemOrdem.map(corpoDe).join('') : corpoDe(null);
  if (!abertos.length && !conf.length && !pagas.length) corpo = '<div class="box vazio"><b>Nenhuma conta ' + (FILTRO === 'minhas' ? 'sua ' : '') + 'em ' + esc(nomeMes(MES)) + '</b>Toque em <b style="display:inline">+ Conta</b> para lançar uma conta só deste mês, ou cadastre uma conta que se repete em Contas fixas.</div>';
  return hero + seg + pizza + dica + corpo;
}

function telaSaldo() {
  if (!S.saldos) return '<div class="box vazio"><b>Saldo só para o Artur</b>O Artur pode liberar em Mais.</div>';
  const h = hoje();
  const pag = S.saldos.filter(s => s.pagavel), res = S.saldos.filter(s => !s.pagavel);
  const disp = pag.filter(s => s.saldo !== null).reduce((a, s) => a + (saldoEstimado(s) || 0), 0);
  const saiConta = (S.lanc || []).filter(l => !l.apagado && l.status === 'aberto' && l.quem === 'Artur' && !ehCartao(l) && (l.mes === mesDe(h) || l.vencimento < h)).reduce((a, l) => a + Number(l.valor || 0), 0);
  const sobra = disp - saiConta;
  const linhaS = s => {
    const est = saldoEstimado(s), pd = pagosDepoisDe(s);
    const ic = /c6/i.test(s.conta) ? '<span class="ico c6">C6</span>' : /bb/i.test(s.conta) ? '<span class="ico bb">BB</span>' : '<span class="ico">R$</span>';
    const sub = s.saldo === null ? 'Saldo ainda não informado' : 'Extrato de ' + ddmm(s.data) + (pd.length ? ' · menos ' + plural(pd.length, 'pagamento', 'pagamentos') + ' depois' : '');
    return '<button class="sl" data-sald="' + esc(s.conta) + '">' + ic + '<span class="tx"><span class="nm">' + esc(s.conta) + '</span><span class="sub mu">' + esc(sub) + '</span></span><span class="v ' + (est === null ? 'inf' : est < 0 ? 'neg' : '') + '">' + (est === null ? (admin() ? 'Informar' : '—') : brl(est)) + '</span>' + CHEV + '</button>';
  };
  return '<section class="hero"><button class="hb" data-det="sobra"><span class="rot">Nas contas para pagar o dia a dia' + CHEV + '</span><span class="big ' + (disp < 0 ? 'neg' : '') + '" data-n="' + disp + '">' + brl(disp) + '</span></button>' +
    dA('<div class="chips"><button class="chip" data-det="contasArtur">Contas do Artur em aberto: <b>') + brl(saiConta) + '</b></button></div>' +
    '<button class="sobra" data-det="sobra"><span>Sobra no fim do mês</span><b class="' + (sobra < 0 ? 'neg' : '') + '">' + brl(sobra) + '</b>' + CHEV + '</button>' + botaoExtrato('Atualiza o saldo e marca as contas pagas') + '</section>' +
    '<div class="sec"><span>Contas correntes</span></div><div class="box">' + pag.map(linhaS).join('') + '</div>' +
    (res.length ? '<div class="sec"><span>Reserva</span><span class="ct">' + brl(res.reduce((a, s) => a + (saldoEstimado(s) || 0), 0)) + '</span></div><div class="box">' + res.map(linhaS).join('') + '</div>' : '') +
    '<p class="mu" style="font-size:.84rem;margin:14px 8px">O saldo parte do último extrato e desconta o que foi marcado como pago depois dele.' + ' Toque numa conta para ver a conta de como chegou no valor' + (admin() ? ' ou informar o saldo novo' : '') + '.</p>';
}

function telaFixas() {
  const cs = (S.contas || []).filter(c => FILTRO === 'todas' || c.quem === eu()?.quem || !eu())
    .sort((a, b) => (a.dia || 31) - (b.dia || 31) || a.nome.localeCompare(b.nome));
  const tot = cs.reduce((a, c) => a + Number(c.valor || 0), 0);
  const seg = '<div class="seg" role="tablist" style="margin-top:6px"><button role="tab" data-f="minhas" class="' + (FILTRO === 'minhas' ? 'on' : '') + '">Minhas</button><button role="tab" data-f="todas" class="' + (FILTRO === 'todas' ? 'on' : '') + '">Da casa toda</button></div>';
  const lin = c => {
    const sub = [];
    if (c.pix_chave) sub.push('<span class="tag">Pix ' + esc(c.pix_tipo || '') + '</span>');
    else if (c.pix_tipo) sub.push('<span class="tag am">falta a chave Pix</span>');
    const como = c.como_pagar || (c.pix_chave ? '' : ({ pix: 'Pix', boleto: 'Boleto', debito: 'Débito automático', cartao: 'No cartão' }[c.forma] || ''));
    if (como) sub.push('<span>' + esc(como) + '</span>');
    return '<button class="it fx" data-conta="' + c.id + '" style="width:100%;text-align:left"><span class="dt" aria-hidden="true"><b>' + (c.dia_txt && /fim/i.test(c.dia_txt) ? 'fim' : (c.dia || '—')) + '</b></span><span class="tx"><span class="nm">' + esc(c.nome) + '</span><span class="sub">' + sub.join('') + '</span></span><span class="dir"><span class="v">' + (c.valor === null ? 'varia' : brl(c.valor)) + '</span>' + (c.variavel && c.valor !== null ? '<span class="mu" style="font-size:.74rem">média</span>' : '') + '</span>' + CHEV + '</button>';
  };
  return '<button class="hero hb hfx" data-det="fixas"><span class="rot">Contas que se repetem todo mês' + CHEV + '</span><span class="big sm" data-n="' + tot + '">' + brl(tot) + '</span><span class="lin">' + plural(cs.length, 'conta', 'contas') + (FILTRO === 'minhas' ? ' suas' : ' da casa') + ' · toque para ver por pessoa e por forma de pagar</span></button>' + seg +
    (cs.length ? (() => {
      const qs = [...new Set(cs.map(c => c.quem))].sort((x, y) => (y === eu()?.quem) - (x === eu()?.quem) || String(x).localeCompare(String(y)));
      if (FILTRO !== 'todas' || qs.length < 2) return '<div class="box">' + cs.map(lin).join('') + '</div>';
      return qs.map(q => { const d = cs.filter(c => c.quem === q); return '<div class="sec"><span>' + esc(q === eu()?.quem ? 'Suas' : (q === 'Thassia' ? 'Da ' : 'Do ') + q) + '</span><span class="ct">' + plural(d.length, 'conta', 'contas') + ' · ' + brl(d.reduce((t, c) => t + Number(c.valor || 0), 0)) + '</span></div><div class="box">' + d.map(lin).join('') + '</div>'; }).join('');
    })() : '<div class="box vazio"><b>Nenhuma conta fixa</b>Cadastre as contas que vencem todo mês, e elas aparecem sozinhas em Pagar.</div>') +
    '<button class="btn sec2" id="novaFixa"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Nova conta fixa</button>' +
    '<p class="mu" style="font-size:.84rem;margin:12px 8px">Mudou o valor ou o dia? Toque na conta. A mudança vale para este mês e os próximos que ainda não foram pagos.</p>';
}

function telaMais() {
  const e = eu() || {};
  let h = '<div class="sec" style="margin-top:14px"><span>Você</span></div><div class="box mais"><div class="sl"><span class="ico">' + esc((e.nome || '?').slice(0, 1)) + '</span><span class="tx"><span class="nm">' + esc(e.nome || '') + '</span><span class="sub mu">' + (admin() ? 'Vê tudo e muda tudo' : 'Vê e marca as suas contas') + '</span></span></div></div>';
  if (admin()) {
    const on = !!S.config?.thassia_ve_saldo;
    h += '<div class="sec"><span>Quem vê o quê</span></div><div class="box mais"><button class="sl" id="tgSaldo" role="switch" aria-checked="' + on + '"><span class="tx"><span class="nm">Thassia vê o saldo</span><span class="sub mu">' + (on ? 'Ela vê os saldos das contas, mas não muda.' : 'Hoje ela vê só as contas a pagar.') + '</span></span><span class="sw ' + (on ? 'on' : '') + '"></span></button></div>';
  }
  h += '<div class="sec"><span>Avisos no celular</span></div><div class="box mais"><button class="sl" id="tgAviso" role="switch" aria-checked="false"><span class="tx"><span class="nm">' + (admin() ? 'Vencimentos e resumo do mês' : 'Avisar antes do vencimento') + '</span><span class="sub mu" id="avisoTx">Verificando…</span></span><span class="sw" id="avisoSw"></span></button></div>';
  h += '<div class="box mais" style="margin-top:10px"><button class="sl" id="maisBusca"><span class="ico"><svg viewBox="0 0 24 24" style="width:18px;height:18px"><circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/></svg></span><span class="tx"><span class="nm">Buscar conta ou movimento</span><span class="sub mu">Por nome, categoria ou valor</span></span>' + CHEV + '</button></div>';
  h += '<div class="sec"><span>O que mudou</span></div><div class="box" id="hist"><div class="log mu">Carregando…</div></div>';
  h += '<div class="sec"><span>App</span></div><div class="box mais">' +
    '<button class="sl" id="instalar"><span class="tx"><span class="nm">Instalar na tela inicial</span><span class="sub mu">No iPhone: Compartilhar › Adicionar à Tela de Início. No Android: menu ⋮ › Instalar app.</span></span></button>' +
    '<button class="sl" id="atualizar"><span class="tx"><span class="nm">Buscar dados de novo</span><span class="sub mu">Versão ' + VERSAO + '</span></span></button>' +
    '<button class="sl" id="sair"><span class="tx"><span class="nm neg">Sair deste celular</span></span></button></div>';
  return h;
}

// ---------- ligações ----------
function ligar() {
  const m = $('#main');
  ligarToques(m, false);
  m.querySelectorAll('[data-abre]').forEach(b => b.onclick = () => abrirConta(b.dataset.abre));
  m.querySelectorAll('[data-paga]').forEach(b => b.onclick = ev => { ev.stopPropagation(); if (PIX_VOLTA && PIX_VOLTA.id === b.dataset.paga) { PIX_VOLTA = null; ls.set('pix_volta', null); } pagarRapido(b.dataset.paga, b); });
  m.querySelectorAll('[data-semchave]').forEach(b => b.onclick = ev => { ev.stopPropagation(); editarFixa(b.dataset.semchave); });
  const vn = $('#vNao'); if (vn) vn.onclick = () => { PIX_VOLTA = null; ls.set('pix_volta', null); trocar(render); };
  if (VIEW === 'resumo') { ligarResumo(m); ligarGrafico(m); }
  m.querySelectorAll('[data-pix]').forEach(b => b.onclick = ev => { ev.stopPropagation(); copiarPixDe(b.dataset.pix, b); });
  m.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { FILTRO = b.dataset.f; ls.set('filtro', FILTRO); trocar(render); });
  m.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => ir(b.dataset.ir));
  m.querySelectorAll('[data-conta]').forEach(b => b.onclick = () => editarFixa(b.dataset.conta));
  const nf = $('#novaFixa'); if (nf) nf.onclick = () => editarFixa(null);
  const tg = $('#tgSaldo'); if (tg) tg.onclick = async () => { const v = !S.config?.thassia_ve_saldo; S.config = { ...(S.config || {}), thassia_ve_saldo: v }; render(); try { await api('config_salvar', { config: { thassia_ve_saldo: v } }); toast(v ? 'A Thassia agora vê o saldo.' : 'O saldo ficou só para você.'); } catch (e) { toast('Não consegui salvar: ' + e.message); carregar(); } };
  const ins = $('#instalar'); if (ins) ins.onclick = () => { if (window._bip) { window._bip.prompt(); window._bip = null; } else toast('Use o menu do navegador para adicionar à tela inicial.'); };
  const at = $('#atualizar'); if (at) at.onclick = () => { toast('Buscando…'); carregar(true); };
  const sa = $('#sair'); if (sa) sa.onclick = () => { if (confirm('Sair deste celular? Para entrar de novo você vai precisar do código.')) sair(true); };
  if ($('#hist')) historico();
  if ($('#tgAviso')) avisosLigar();
  const mb = $('#maisBusca'); if (mb) mb.onclick = () => abrirBusca();
  ligarSegurar(m);
  const ds = $('#dicaSeg'); if (ds) ds.onclick = () => { ls.set('dica_seg', true); ds.remove(); };
}
function ir(v) { if (v === VIEW) return; if (v === 'resumo') carregarRel(); history.pushState({ v }, ''); trocar(() => { VIEW = v; render(); scrollTo(0, 0); }); }
function trocar(fn) {
  if (document.startViewTransition && !reduz()) { try { window._vt?.skipTransition(); } catch (e) {} window._vt = document.startViewTransition(fn); }
  else fn();
}
let VOLTANDO = false; // a folha fechou pelo botão: o history.back() não deve trocar de tela
addEventListener('popstate', () => { if (VOLTANDO) { VOLTANDO = false; return; } if (fecharFolha()) return; if (VIEW !== 'pagar') trocar(() => { VIEW = 'pagar'; render(); }); });

// ---------- ações ----------
function acharL(id) { return (S?.lanc || []).find(l => l.id === id); }
function pagoDePadrao(l) {
  if (ehCartao(l)) return 'Cartão';
  if (ehDebito(l)) return 'BB conta corrente';
  return ULT_PAGO_DE || 'C6 Empresas';
}
async function copiarPixDe(id, el) {
  const l = acharL(id), p = l && pixDe(l); if (!p) return;
  const ok = await copiar(copiaPix(p.chave, p.tipo));
  vib(8);
  if (el) { el.classList.remove('copiou'); void el.offsetWidth; el.classList.add('copiou'); }
  if (ok) marcarIdaAoBanco(id);
  toast(ok ? 'Chave copiada' + (p.nome ? ' de ' + p.nome.split(' ')[0] : '') + '. Pague no app do banco e volte aqui.' : 'Não consegui copiar. Chave: ' + p.chave);
}
async function pagarRapido(id, btn) {
  const l = acharL(id); if (!l) return;
  const c = contaDe(l);
  if (l.valor === null || l.valor === undefined || (c && c.variavel)) return abrirConta(id, true);
  const d = { id, valor_pago: l.valor, pago_em: hoje(), pago_de: pagoDePadrao(l) };
  marcarPago(l, d, btn);
}
function marcarPago(l, d, btn) {
  const antes = { ...l };
  Object.assign(l, { status: 'pago', valor_pago: Number(d.valor_pago), pago_em: d.pago_em, pago_de: d.pago_de, pago_por: eu()?.nome });
  if (d.pago_de && d.pago_de !== 'Cartão') { ULT_PAGO_DE = d.pago_de; ls.set('pago_de', d.pago_de); }
  if (S.pagos_depois && d.pago_de) S.pagos_depois.push({ id: l.id, nome: l.nome, valor_pago: Number(d.valor_pago), pago_em: d.pago_em, pago_de: d.pago_de });
  vib([10, 40, 14]);
  const row = btn && btn.closest('.it');
  const fim = () => { salvarCache(); trocar(render); };
  if (row && !reduz()) {
    const st = document.createElement('span'); st.className = 'stamp'; st.textContent = 'PAGO'; row.appendChild(st);
    btn.remove(); row.classList.add('saindo'); setTimeout(fim, 950);
  } else fim();
  toast('Paga: ' + l.nome + ' · ' + brl(d.valor_pago), 'Desfazer', () => desfazer(l.id, antes));
  enviar('pagar', d);
}
function desfazer(id, antes) {
  const l = acharL(id); if (!l) return;
  Object.assign(l, antes || { status: 'aberto', valor_pago: null, pago_em: null, pago_de: null, pago_por: null });
  if (!antes) l.status = 'aberto';
  if (S.pagos_depois) S.pagos_depois = S.pagos_depois.filter(p => p.id !== id);
  salvarCache(); trocar(render);
  enviar('desfazer', { id });
  toast('Voltou para a lista: ' + l.nome);
}
async function enviar(acao, d) {
  OPS.push({ acao, d, t: Date.now() }); ls.set('ops', OPS);
  await esvaziar();
}
let ESVAZIANDO = false;
async function esvaziar() {
  if (ESVAZIANDO) return; ESVAZIANDO = true;
  try {
    while (OPS.length) {
      const op = OPS[0];
      try { const r = await api(op.acao, op.d); if (r.ver) VER = r.ver; }
      catch (e) {
        if (e.servidor) { toast('Não consegui salvar: ' + e.message); OPS.shift(); ls.set('ops', OPS); await carregar(); continue; }
        break; // sem internet: tenta de novo depois
      }
      OPS.shift(); ls.set('ops', OPS);
    }
  } finally { ESVAZIANDO = false; render(); }
}

