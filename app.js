// Finanças da Casa · app do Artur e da Thassia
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

// ---------- Resumo (informes e comparativos do antigo painel) e Pix à vista ----------
let REL = null;           // { mes, mov, rel, ultimo_mov }
let REL_CAT = 'Saída', REL_MOV = '', REL_TODOS = false, REL_CARREGANDO = false;
let RES_ABA = ls.get('res_aba', 'geral');

const r2 = v => Math.round(v * 100) / 100;
const soma = (a, f) => a.reduce((t, x) => t + Number(f(x) || 0), 0);
const bancoDe = m => /BB|Ourocard/i.test(m || '') ? 'Banco do Brasil' : /C6/i.test(m || '') ? 'C6' : 'Outros';
const brlK = v => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return a >= 1000 ? s + 'R$ ' + (a / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : s + 'R$ ' + Math.round(a).toLocaleString('pt-BR'); };
const nomeMesCurto = m => MESES[Number(m.slice(5, 7)) - 1];

async function carregarRel(forcar) {
  if (!admin() || REL_CARREGANDO) return;
  const mes = MES;
  if (!REL || REL.mes !== mes) REL = ls.get('rel_' + mes, null);
  REL_CARREGANDO = true;
  try {
    const r = await api('relatorio', { mes });
    if (mes !== MES) return;
    REL = r; ls.set('rel_' + mes, r);
    if (VIEW === 'resumo') trocar(render);
  } catch (e) { if (forcar || !REL) toast(e.servidor ? e.message : 'Sem internet. Mostrando o que estava guardado.'); if (VIEW === 'resumo') render(); }
  finally { REL_CARREGANDO = false; }
}

// sobra no fim do mês: saldo de hoje nas contas do dia a dia menos as contas do Artur que ainda saem delas (o cartão vai na fatura)
function dispHoje() { return (S?.saldos || []).filter(s => s.pagavel && s.saldo !== null).reduce((a, s) => a + (saldoEstimado(s) || 0), 0); }
function sobraFimMes() { return dispHoje() - soma(faltaArturHoje(), l => l.valor); }
// todas as contas do Artur em aberto (com as do cartão): é o "Falta pagar" do Pagar e do Resumo
function faltaArturTudo() {
  const h = hoje();
  if (MES < mesDe(h)) return [];
  return (S?.lanc || []).filter(l => !l.apagado && l.status === 'aberto' && l.quem === 'Artur' && (l.mes === MES || l.vencimento < h)).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
}
// contas do Artur ainda em aberto neste mês (e atrasadas), fora o que vai no cartão
function faltaArtur() {
  const h = hoje();
  if (MES < mesDe(h)) return []; // mês que já acabou não tem mais o que pagar
  return (S?.lanc || []).filter(l => !l.apagado && l.status === 'aberto' && l.quem === 'Artur' && !ehCartao(l) && (l.mes === MES || l.vencimento < h));
}

function niceTicks(lo, hi, n) {
  const span = hi - lo || 1, step0 = span / n, p = Math.pow(10, Math.floor(Math.log10(step0)));
  const step = [1, 2, 2.5, 5, 10].map(k => k * p).find(s => s >= step0) || p * 10;
  const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step, t = [];
  for (let v = a; v <= b + step / 2; v += step) t.push(Math.round(v));
  return t;
}

function graficoFluxo(mov, falta) {
  const ult = Number(MES === '2026-02' ? 28 : new Date(Date.UTC(+MES.slice(0, 4), +MES.slice(5, 7), 0)).getUTCDate());
  const dia = d => Number(String(d).slice(8, 10));
  const h = hoje();
  const ultMov = mov.length ? Math.max(...mov.map(m => dia(m.data))) : 0;
  const hojeD = mesDe(h) === MES ? dia(h) : mesDe(h) > MES ? ult : 0;
  const corte = Math.max(ultMov, hojeD);
  const porDia = {}; mov.forEach(m => { const d = dia(m.data); porDia[d] = (porDia[d] || 0) + (m.tipo === 'Entrada' ? 1 : -1) * Number(m.valor); });
  const venc = {}; falta.forEach(l => { const d = l.vencimento.slice(0, 7) === MES ? Math.max(dia(l.vencimento), corte || 1) : (corte || 1); venc[d] = (venc[d] || 0) + Number(l.valor || 0); });
  const pts = []; let acc = 0, proj = 0;
  for (let d = 1; d <= ult; d++) {
    if (d <= corte) { acc += porDia[d] || 0; proj = acc; pts.push({ d, real: r2(acc), proj: d === corte ? r2(acc) : null }); }
    else pts.push({ d, real: null, proj: null });
  }
  if (corte === 0) { proj = 0; }
  for (let d = Math.max(corte, 1); d <= ult; d++) { if (d > corte || corte === 0) { proj -= venc[d] || 0; pts[d - 1].proj = r2(proj); } else if (venc[d]) { proj -= venc[d]; pts[d - 1].proj = r2(proj); } }
  const vals = pts.flatMap(p => [p.real, p.proj]).filter(v => v !== null);
  if (!vals.length) return '';
  const W = Math.max(280, Math.min(600, ($('#main')?.clientWidth || 360) - 34)), H = 200;
  const ticks = niceTicks(Math.min(0, ...vals), Math.max(0, ...vals), 4);
  const lo = ticks[0], hi = ticks[ticks.length - 1];
  const ml = Math.max(...ticks.map(t => brlK(t).length)) * 6.4 + 8, mr = 10, mt = 24, mb = 22;
  const x = d => ml + (d - 1) / (ult - 1) * (W - ml - mr), y = v => mt + (hi - v) / (hi - lo || 1) * (H - mt - mb);
  GF = { pts, W, H, ml, mr, mt, mb, ult, x, y, corte };
  const step = (arr, k) => { let s = '', prev = null; arr.forEach(p => { if (p[k] === null) return; if (prev === null) s += 'M' + x(p.d).toFixed(1) + ' ' + y(p[k]).toFixed(1); else s += 'H' + x(p.d).toFixed(1) + 'V' + y(p[k]).toFixed(1); prev = p; }); return s; };
  let g = '';
  ticks.forEach(t => { g += '<line class="' + (t === 0 ? 'zero' : 'grid') + '" x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(t).toFixed(1) + '" y2="' + y(t).toFixed(1) + '"/><text class="yt" x="' + (ml - 6) + '" y="' + (y(t) + 4).toFixed(1) + '">' + esc(brlK(t)) + '</text>'; });
  [1, 8, 15, 22, ult].forEach((d, i, a) => { g += '<text class="xt" x="' + x(d).toFixed(1) + '" y="' + (H - 4) + '" text-anchor="' + (i === 0 ? 'start' : i === a.length - 1 ? 'end' : 'middle') + '">' + String(d).padStart(2, '0') + '/' + MES.slice(5, 7) + '</text>'; });
  const negs = pts.filter(p => p.proj !== null && p.proj < 0);
  if (negs.length) { let a = 'M' + x(negs[0].d).toFixed(1) + ' ' + y(0).toFixed(1); negs.forEach(p => { a += 'V' + y(p.proj).toFixed(1) + 'H' + x(Math.min(p.d + 1, ult)).toFixed(1); }); a += 'V' + y(0).toFixed(1) + 'Z'; g += '<path class="risco" d="' + a + '"/>'; }
  const sr = step(pts, 'real');
  if (sr && corte > 0) g += '<path class="area" d="' + sr + 'V' + y(Math.max(lo, Math.min(hi, 0))).toFixed(1) + 'H' + x(1).toFixed(1) + 'Z"/>';
  g += '<path class="proj" d="' + step(pts, 'proj') + '"/><path class="real" d="' + sr + '"/>';
  const fim = pts[pts.length - 1].proj ?? pts[pts.length - 1].real;
  if (corte > 0) {
    const pr = pts[corte - 1];
    g += '<circle class="pt" cx="' + x(pr.d).toFixed(1) + '" cy="' + y(pr.real).toFixed(1) + '" r="4.5"/>';
    g += '<text class="lb" x="' + x(pr.d).toFixed(1) + '" y="' + (y(pr.real) - 10).toFixed(1) + '" text-anchor="' + (x(pr.d) > W * .62 ? 'end' : x(pr.d) < W * .3 ? 'start' : 'middle') + '">' + (pr.d === hojeD ? 'Hoje ' : String(pr.d).padStart(2, '0') + '/' + MES.slice(5, 7) + ' ') + esc(brl(pr.real)) + '</text>';
  }
  if (fim !== null && corte < ult) {
    g += '<circle class="ptf" cx="' + x(ult).toFixed(1) + '" cy="' + y(fim).toFixed(1) + '" r="4"/>';
    g += '<text class="lb b' + (fim < 0 ? ' neg' : '') + '" x="' + x(ult).toFixed(1) + '" y="' + (y(fim) + (fim < 0 ? 18 : -10)).toFixed(1) + '" text-anchor="end">' + ult + '/' + MES.slice(5, 7) + ' ' + esc(brl(fim)) + '</text>';
  }
  g += '<g class="scrub" style="display:none"><line y1="' + mt + '" y2="' + (H - mb) + '"/><circle r="5"/><rect y="0" height="20" rx="6"/><text y="14"></text></g>';
  g += '<rect class="hit" x="0" y="0" width="' + W + '" height="' + H + '"/>';
  return '<svg class="graf" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" aria-label="Resultado acumulado de ' + esc(nomeMesCurto(MES)) + ' por dia: ' + (corte ? 'hoje ' + brl(pts[corte - 1].real) + ', ' : '') + 'fecha o mês em ' + brl(fim) + '. Toque num dia para ver os movimentos.">' + g + '</svg>' +
    '<div class="leg"><span><i></i>Até agora</span><span><i class="tr"></i>Com as contas que faltam</span><span class="lgd">Toque num dia para ver o que entrou e saiu</span></div>';
}

function barras(rows, tot, cls) {
  const mx = Math.max(1, ...rows.map(r => r.v));
  return '<div class="cb">' + rows.map(r =>
    '<div class="cbr"><span class="cbn">' + esc(r.n) + '</span><span class="cbt"><i class="' + (cls || '') + '" style="width:' + Math.max(1.5, r.v / mx * 100).toFixed(1) + '%"></i></span><span class="cbv">' + brl(r.v) + (tot ? '<small>' + Math.round(r.v / tot * 100) + '%</small>' : '') + '</span></div>').join('') + '</div>';
}

function telaResumo() {
  if (!admin()) return '<div class="box vazio"><b>Resumo só para o Artur</b>Aqui ficam os movimentos e comparativos das contas dele.</div>';
  if (!REL || REL.mes !== MES) { REL = ls.get('rel_' + MES, null); if (!REL || REL.mes !== MES) { carregarRel(); return esqueleto(); } }
  const prev = somaMes(MES, -1);
  const mov = REL.mov.filter(m => mesDe(m.data) === MES), movA = REL.mov.filter(m => mesDe(m.data) === prev);
  const ent = soma(mov.filter(m => m.tipo === 'Entrada'), m => m.valor), sai = soma(mov.filter(m => m.tipo === 'Saída'), m => m.valor);
  const saldoMes = ent - sai;
  const falta = faltaArtur(), fTot = soma(falta, l => l.valor);
  const faltaT = faltaArturTudo(), fTudo = soma(faltaT, l => l.valor), fCartao = fTudo - fTot;
  const fecha = saldoMes - fTot;
  const conf = (S?.lanc || []).filter(l => !l.apagado && l.status === 'conferir');
  const cob = REL.rel?.mov_cobertura?.[MES];
  const ultData = mov.length ? mov.map(m => m.data).sort().pop() : null;
  const nm = nomeMesCurto(MES);
  let h = '';
  // frase com a resposta
  const nl = (v, a, cls) => '<button class="nl num ' + (cls || '') + '" ' + a + '>' + brl(v) + '</button>';
  if (mov.length) h += '<section class="hero rz"><p class="frase">Em ' + esc(nm) + ' entraram ' + nl(ent, 'data-tipo="Entrada"', 'pos') + ' e saíram ' + nl(sai, 'data-tipo="Saída"') + '. ' +
    (MES < mesDe(hoje()) ? 'O resultado do mês foi ' + nl(saldoMes, 'data-det="fecha"', saldoMes < 0 ? 'neg' : 'pos') + '.' : fTot ? 'Pagando o que falta, o resultado do mês fica em ' + nl(fecha, 'data-det="fecha"', fecha < 0 ? 'neg' : 'pos') + ', sem contar novos cachês.' : 'Sem contas em aberto, o resultado do mês está em ' + nl(saldoMes, 'data-det="fecha"', saldoMes < 0 ? 'neg' : 'pos') + '.') + '</p>' +
    '<p class="mu cob">Movimentos até ' + ddmm(ultData) + (cob ? ' · ' + esc(cob) : '') + '</p></section>';
  else h += '<section class="hero rz"><p class="frase">Ainda não há movimentos de ' + esc(nm) + ' no app.</p><p class="mu cob">Eles entram quando os extratos chegam, ou toque em <b>+ Movimento</b>.</p></section>';
  // números-chave: os mesmos nomes do Pagar e do Saldo
  const passou = MES < mesDe(hoje()), temSobra = !!(S?.saldos && MES === mesDe(hoje()));
  h += '<div class="kp">' +
    '<button class="k hi" data-det="fecha"><span>Resultado do mês</span><b class="' + (fecha < 0 ? 'neg' : '') + '" data-n="' + fecha + '">' + brl(fecha) + '</b><small>' + (passou ? 'Entrou menos saiu' : 'Entrou menos saiu, já contando o que falta pagar') + '</small></button>' +
    (passou ? '<button class="k" data-tipo="Entrada"><span>Entrou</span><b class="pos">' + brl(ent) + '</b></button><button class="k" data-tipo="Saída"><span>Saiu</span><b>' + brl(sai) + '</b></button>'
      : '<button class="k" data-det="faltaArtur"><span>Falta pagar</span><b class="am">' + brl(fTudo) + '</b><small>' + plural(faltaT.length, 'conta', 'contas') + (fCartao ? ', ' + brl(fCartao) + ' no cartão' : '') + '</small></button>' +
        (temSobra ? (() => { const fim = dispHoje() - fTot; return '<button class="k" data-det="sobra"><span>Sobra no fim do mês</span><b class="' + (fim < 0 ? 'neg' : '') + '">' + brl(fim) + '</b><small>Saldo de hoje menos o que falta</small></button>'; })() : '')) +
    '<button class="k" data-det="conferir"><span>Sem comprovante</span><b>' + brl(soma(conf, l => l.valor)) + '</b><small>' + (conf.length ? 'Conferir ' + plural(conf.length, 'conta', 'contas') : 'Nada para conferir') + '</small></button>' +
    '</div>';
  // fluxo
  if (mov.length) h += '<div class="sec"><span>Como o mês deve fechar</span><span class="ct">arraste no gráfico</span></div><div class="box pad">' + graficoFluxo(mov, falta) + '</div>';
  const c1 = h.length;
  // por categoria
  const tipoMov = mov.filter(m => m.tipo === REL_CAT);
  const totT = soma(tipoMov, m => m.valor);
  const cats = Object.entries(tipoMov.reduce((a, m) => (a[m.categoria || 'Outros'] = (a[m.categoria || 'Outros'] || 0) + Number(m.valor), a), {})).map(([n, v]) => ({ n, v: r2(v) })).sort((a, b) => b.v - a.v);
  h += '<div class="sec"><span>Por categoria</span><span class="ct">' + brl(totT) + '</span></div>' +
    '<div class="seg" role="tablist"><button role="tab" data-rc="Saída" class="' + (REL_CAT === 'Saída' ? 'on' : '') + '" aria-selected="' + (REL_CAT === 'Saída') + '">Saídas</button><button role="tab" data-rc="Entrada" class="' + (REL_CAT === 'Entrada' ? 'on' : '') + '" aria-selected="' + (REL_CAT === 'Entrada') + '">Entradas</button></div>' +
    '<div class="box pad">' + (cats.length ? barrasT(cats.map(c => ({ ...c, a: 'data-cat="' + esc(c.n) + '" data-ct="' + REL_CAT + '"' })), totT, REL_CAT === 'Entrada' ? 'ok' : '') : '<p class="mu" style="margin:0">Nada neste mês.</p>') + '</div>';
  // limites
  const lim = (REL.rel?.limites || []).map(l => { const g = soma(mov.filter(m => m.tipo === 'Saída' && m.categoria === l.categoria), m => m.valor); return { ...l, gasto: r2(g), pct: Math.round(g / (Number(l.limite) || 1) * 100) }; }).sort((a, b) => b.pct - a.pct);
  if (lim.length) {
    const passou = lim.filter(l => l.pct >= 100);
    h += '<div class="sec"><span>Limites do mês</span><span class="ct">' + (passou.length ? '<b class="neg">' + plural(passou.length, 'passou', 'passaram') + '</b>' : 'tudo dentro') + '</span></div><div class="box lim">' +
      lim.map(l => { const st = l.pct >= 100 ? ['rd', 'passou do limite'] : l.pct >= 80 ? ['am', 'atenção'] : null;
        return '<button class="lr tq" data-cat="' + esc(l.categoria) + '" data-ct="Saída"><div class="lt"><b>' + esc(l.categoria) + (st ? ' <span class="tag ' + st[0] + '">' + st[1] + '</span>' : '') + '</b><span class="num">' + brl(l.gasto) + ' de ' + brl(l.limite) + ' · ' + l.pct + '%</span></div><div class="ltk"><i class="' + (st ? st[0] : '') + '" style="--w:' + Math.min(100, l.pct) + '%"></i></div></button>'; }).join('') +
      '<button class="mais-l" id="edLim">Mudar todos os limites</button></div>';
  }
  // comparativo com o mês anterior
  if (movA.length && mov.length) {
    const sA = movA.filter(m => m.tipo === 'Saída'), sB = mov.filter(m => m.tipo === 'Saída');
    const ca = sA.reduce((a, m) => (a[m.categoria] = (a[m.categoria] || 0) + Number(m.valor), a), {}), cb = sB.reduce((a, m) => (a[m.categoria] = (a[m.categoria] || 0) + Number(m.valor), a), {});
    const rows = [...new Set([...Object.keys(ca), ...Object.keys(cb)])].map(c => ({ c, a: r2(ca[c] || 0), b: r2(cb[c] || 0) })).sort((x, y) => Math.max(y.a, y.b) - Math.max(x.a, x.b));
    const mx = Math.max(1, ...rows.flatMap(r => [r.a, r.b]));
    const tA = soma(sA, m => m.valor), tB = soma(sB, m => m.valor);
    const aCob = REL.rel?.mov_cobertura?.[prev];
    h += '<div class="sec"><span>' + esc(nomeMesCurto(prev)) + ' × ' + esc(nm) + '</span></div><div class="box pad">' +
      '<p class="frase sm">Saídas: <b class="num">' + brl(tA) + '</b> em ' + esc(nomeMesCurto(prev)) + ' inteiro, <b class="num">' + brl(tB) + '</b> em ' + esc(nm) + (MES === mesDe(hoje()) ? ' até agora' : '') + '.</p>' +
      '<div class="cmp">' + rows.map(r => '<button class="cr tq" data-cat="' + esc(r.c) + '" data-ct="Saída"><span class="cbn">' + esc(r.c) + '</span><span class="cbars"><span class="cl"><i class="a" style="width:calc((100% - 6.4em) * ' + Math.max(1, r.a / mx * 100).toFixed(1) + ' / 100)"></i><em>' + (r.a ? brl(r.a) : '—') + '</em></span><span class="cl"><i style="width:calc((100% - 6.4em) * ' + Math.max(1, r.b / mx * 100).toFixed(1) + ' / 100)"></i><em>' + (r.b ? brl(r.b) : '—') + '</em></span></span></button>').join('') + '</div>' +
      '<div class="leg"><span><i class="sq a"></i>' + esc(nomeMesCurto(prev)) + '</span><span><i class="sq"></i>' + esc(nm) + '</span></div>' +
      (aCob ? '<p class="mu nota">' + esc(nomeMesCurto(prev)[0].toUpperCase() + nomeMesCurto(prev).slice(1)) + ': ' + esc(aCob) + '.</p>' : '') + '</div>';
  }
  const c2 = h.length;
  // por banco
  if (mov.length) {
    const bs = Object.entries(mov.reduce((a, m) => { const b = bancoDe(m.meio); a[b] = a[b] || { e: 0, s: 0 }; a[b][m.tipo === 'Entrada' ? 'e' : 's'] += Number(m.valor); return a; }, {})).sort((x, y) => y[1].e - x[1].e);
    h += '<div class="sec"><span>Por banco</span></div><div class="box"><div class="tb"><div class="th"><span>Conta</span><span>Entrou</span><span>Saiu</span><span>Saldo</span></div>' +
      bs.map(([b, v]) => '<button class="tr tq" data-banco="' + esc(b) + '"><span>' + esc(b) + '</span><span class="pos">' + brl(v.e) + '</span><span>' + brl(v.s) + '</span><span class="' + (v.e - v.s < 0 ? 'neg' : 'pos') + '">' + brl(v.e - v.s) + '</span></button>').join('') + '</div></div>';
  }
  // movimentos
  const lista = mov.filter(m => !REL_MOV || m.tipo === REL_MOV).sort((a, b) => b.data.localeCompare(a.data));
  const mostra = REL_TODOS ? lista : lista.slice(0, 12);
  h += '<div class="sec"><span>Movimentos</span><span class="ct">' + plural(lista.length, 'lançamento', 'lançamentos') + '</span></div>' +
    '<div class="seg" role="tablist"><button role="tab" data-rm="" class="' + (!REL_MOV ? 'on' : '') + '">Todos</button><button role="tab" data-rm="Entrada" class="' + (REL_MOV === 'Entrada' ? 'on' : '') + '">Entradas</button><button role="tab" data-rm="Saída" class="' + (REL_MOV === 'Saída' ? 'on' : '') + '">Saídas</button></div>' +
    '<div class="box">' + (mostra.length ? mostra.map(m => '<button class="mv" data-mov="' + m.id + '"><span class="md">' + ddmm(m.data) + '</span><span class="tx"><span class="nm">' + esc(m.descricao) + '</span><span class="sub"><span class="tag">' + esc(m.categoria || 'Outros') + '</span><span>' + esc(m.meio || '') + '</span></span></span><span class="v ' + (m.tipo === 'Entrada' ? 'pos' : '') + '">' + (m.tipo === 'Entrada' ? '+ ' : '− ') + brl(m.valor) + '</span></button>').join('') : '<div class="vazio">Nenhum movimento.</div>') +
    (lista.length > mostra.length ? '<button class="mais-l" id="movTodos">Ver todos os ' + lista.length + '</button>' : '') + '</div>' +
    '<div class="row2 rzb"><button class="btn sec2" id="novoMov"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg>Movimento</button><button class="btn sec2" data-extrato="1">' + ICO_EXT + 'Extrato</button></div>';
  const c3 = h.length;
  // metas
  const tc = REL.rel?.tcross, metas = REL.rel?.metas || [];
  if (tc || metas.length) {
    h += '<div class="sec"><span>Metas</span></div><div class="box pad">';
    if (tc) {
      const pct = Math.round(tc.parcelas_pagas / tc.parcelas_total * 100);
      h += '<button class="meta mt" data-det="tcross"><div class="lt"><b>Quitar o T-Cross</b><span class="num">' + tc.parcelas_pagas + ' de ' + tc.parcelas_total + ' parcelas</span></div><div class="ltk" role="img" aria-label="' + pct + '% das parcelas pagas"><i style="width:' + pct + '%"></i></div>' +
        '<div class="kp3"><div><span>Parcela</span><b>' + brl(tc.parcela) + '</b></div><div><span>Quitar hoje' + (tc.simulado_em ? ' (simulação de ' + esc(tc.simulado_em.slice(0, 5)) + ')' : '') + '</span><b>' + brl(tc.quitacao_hoje) + '</b></div><div><span>Desconto de juros</span><b class="pos">' + brl(tc.desconto_quitacao) + '</b></div></div>' +
        '<p class="mu nota">Termina em ' + esc(tc.termina) + '.</p></button>';
    }
    h += metas.map((m, i) => { const p = Math.max(0, Math.min(100, Math.round(m.atual / (m.alvo || 1) * 100)));
      return '<button class="meta mt" data-meta="' + i + '"><div class="lt"><b>' + esc(m.meta) + '</b><span class="num">' + brl(m.atual) + ' de ' + brl(m.alvo) + '</span></div><div class="ltk" role="img" aria-label="' + p + '%"><i style="width:' + p + '%"></i></div><p class="mu nota">' + esc([m.nota, m.prazo ? 'prazo: ' + m.prazo : ''].filter(Boolean).join(' · ')) + '</p></button>'; }).join('');
    h += '</div>';
  }
  // compras parceladas no cartão
  const pc = parcelasCartao();
  if (pc) {
    const prox = pc.meses[0];
    h += '<div class="sec"><span>Parcelas no cartão</span><span class="ct">da casa faltam ' + brl(pc.resta) + '</span></div><div class="box pad">' +
      '<p class="frase sm">' + (prox ? 'Na fatura de ' + esc(prox.nm) + ' vêm <b class="num">' + brl(prox.v) + '</b> de parcelas da casa, de ' + plural(prox.n, 'compra', 'compras') + '. A última cai na fatura de ' + esc(pc.ultimo) + '.' : 'Nenhuma parcela da casa para os próximos meses.') + '</p>' +
      barrasT(pc.meses.map(m => ({ n: m.nm, v: m.v, s: plural(m.n, 'compra', 'compras'), a: 'data-det="parcelas"' })), 0, 'am') +
      pc.outros.map(o => '<button class="sl rec" data-det="parcelas"><span class="tx"><span class="nm">' + esc(o.quem) + ' paga o ' + esc(o.nomes) + '</span><span class="sub mu">Passa no seu cartão, fora das contas da casa. ' + brl(o.mes) + ' por mês até ' + esc(o.fim) + '.</span></span><span class="v pos">' + brl(o.resta) + '</span>' + CHEV + '</button>').join('') +
      '<button class="mais-l" data-det="parcelas">Ver o que é cada compra</button></div>';
  }
  // contas fixas por pessoa, INSS e MEI
  const cs = S?.contas || [];
  const fa = soma(cs.filter(c => c.quem === 'Artur'), c => c.valor), ft = soma(cs.filter(c => c.quem === 'Thassia'), c => c.valor);
  h += '<div class="sec"><span>Contas fixas por mês</span><span class="ct">' + brl(fa + ft) + '</span></div><div class="kp"><button class="k" data-ir="fixas"><span>Do Artur</span><b>' + brl(fa) + '</b></button><button class="k" data-ir="fixas"><span>Da Thassia</span><b>' + brl(ft) + '</b></button></div>';
  const inss = REL.rel?.inss, mei = REL.rel?.mei;
  if (inss || mei) {
    h += '<details class="mx"><summary><div class="sec"><svg class="chev" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M9 6l6 6-6 6"/></svg><span>INSS e MEI</span></div></summary>';
    if (inss) h += '<div class="box"><div class="tb t4"><div class="th"><span>Cenário</span><span>Pró-labore</span><span>INSS/mês</span><span>Aos 65</span></div>' + inss.cenarios.map(c => '<div class="tr"><span>' + esc(c.cenario) + '</span><span>' + brl(c.prolabore) + '</span><span>' + brl(c.inss_mes) + '</span><span>~' + brl(c.aposentadoria_65).replace(',00', '') + '</span></div>').join('') + '</div><p class="mu nota pad2">' + esc(inss.nota || '') + '</p></div>';
    if (mei) h += '<div class="sec"><span>Dívidas do MEI (Nosso Som)</span><span class="ct">' + brl(soma(mei.itens, i => i.valor)) + '</span></div><div class="box">' + mei.itens.map(i => '<div class="sl"><span class="tx"><span class="nm">' + esc(i.item) + '</span><span class="sub"><span class="tag">' + esc(i.situacao) + '</span></span></span><span class="v">' + brl(i.valor) + '</span></div>').join('') + '<p class="mu nota pad2">' + esc(mei.nota || '') + '</p></div>';
    h += '</details>';
  }
  // três abas para a tela não ficar comprida
  const abas = [['geral', 'Visão geral'], ['gastos', 'Gastos'], ['mov', 'Movimentos']];
  const corpo = RES_ABA === 'gastos' ? h.slice(c1, c2) : RES_ABA === 'mov' ? h.slice(c2, c3) : h.slice(0, c1) + h.slice(c3);
  return '<div class="seg abas" role="tablist" aria-label="Partes do resumo">' + abas.map(([k, t]) => '<button role="tab" data-ra="' + k + '" class="' + (RES_ABA === k ? 'on' : '') + '" aria-selected="' + (RES_ABA === k) + '">' + t + '</button>').join('') + '</div>' + corpo;
}

function ligarResumo(m) {
  m.querySelectorAll('[data-ra]').forEach(b => b.onclick = () => { if (RES_ABA === b.dataset.ra) return; RES_ABA = b.dataset.ra; ls.set('res_aba', RES_ABA); vib(6); trocar(render); scrollTo(0, 0); });
  m.querySelectorAll('[data-rc]').forEach(b => b.onclick = () => { REL_CAT = b.dataset.rc; trocar(render); });
  m.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { REL_MOV = b.dataset.rm; REL_TODOS = false; trocar(render); });
  m.querySelectorAll('[data-mov]').forEach(b => b.onclick = () => editarMov(REL.mov.find(x => x.id === b.dataset.mov)));
  m.querySelectorAll('[data-meta]').forEach(b => b.onclick = () => editarMeta(Number(b.dataset.meta)));
  const t = $('#movTodos'); if (t) t.onclick = () => { REL_TODOS = true; render(); };
  const n = $('#novoMov'); if (n) n.onclick = () => editarMov(null);
  const l = $('#edLim'); if (l) l.onclick = editarLimites;
}

const CATS = ['Mercado', 'Alimentação', 'Casa', 'Educação', 'Carro', 'Transporte', 'Saúde', 'Família', 'Shows', 'Seguros', 'Cartão', 'Impostos MEI', 'Assinaturas', 'Outros'];
function editarMov(mv) {
  const novo = !mv;
  mv = mv || { data: MES === mesDe(hoje()) ? hoje() : MES + '-01', tipo: 'Saída', descricao: '', categoria: 'Outros', valor: null, meio: 'Pix C6' };
  const cats = [...new Set([...CATS, ...(REL?.mov || []).map(x => x.categoria).filter(Boolean)])];
  const html = '<h2 id="shT">' + (novo ? 'Novo movimento' : esc(mv.descricao)) + '</h2><p class="meta">' + (novo ? 'Entra no Resumo deste mês.' : esc((mv.meio || '') + ' · ' + ddmm(mv.data))) + '</p>' +
    '<div class="f"><span>Tipo</span><div class="opts" id="mT">' + ['Saída', 'Entrada'].map(t => '<button type="button" data-t="' + t + '" class="' + (t === mv.tipo ? 'on' : '') + '">' + t + '</button>').join('') + '</div></div>' +
    '<label class="f"><span>Descrição</span><input id="mD" value="' + esc(mv.descricao) + '"' + (novo ? ' autofocus' : '') + ' autocomplete="off"></label>' +
    '<div class="row2"><label class="f"><span>Valor</span><input id="mV" inputmode="decimal" value="' + valBR(mv.valor) + '" placeholder="0,00"></label><label class="f"><span>Data</span><input id="mDt" type="date" value="' + esc(mv.data) + '"></label></div>' +
    '<div class="f"><span>Categoria</span><div class="opts" id="mC">' + cats.map(c => '<button type="button" data-c="' + esc(c) + '" class="' + (c === mv.categoria ? 'on' : '') + '">' + esc(c) + '</button>').join('') + '</div></div>' +
    '<label class="f"><span>Meio</span><input id="mM" value="' + esc(mv.meio || '') + '" placeholder="Pix C6, Débito BB…"></label>' +
    '<button class="btn" id="mOk">Salvar</button>' + (novo ? '' : '<button class="btn lnk" id="mDel">Apagar este movimento</button>');
  folha(html, s => {
    let t = mv.tipo, c = mv.categoria;
    s.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { t = b.dataset.t; s.querySelectorAll('[data-t]').forEach(x => x.classList.toggle('on', x === b)); });
    s.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { c = b.dataset.c; s.querySelectorAll('[data-c]').forEach(x => x.classList.toggle('on', x === b)); });
    s.querySelector('#mOk').onclick = async ev => {
      const d = { tipo: t, categoria: c, descricao: s.querySelector('#mD').value.trim(), valor: numBR(s.querySelector('#mV').value), data: s.querySelector('#mDt').value, meio: s.querySelector('#mM').value.trim() };
      if (d.valor === null) { s.querySelector('#mV').focus(); toast('Escreva o valor.'); return; }
      if (!d.data) { toast('Escolha a data.'); return; }
      if (!novo) d.id = mv.id;
      ev.target.disabled = true; ev.target.innerHTML = '<span class="spin"></span> Salvando…';
      try { await api('mov_salvar', { d }); fecharFolha(true); toast(novo ? 'Movimento lançado.' : 'Salvo.'); await carregarRel(); }
      catch (e) { ev.target.disabled = false; ev.target.textContent = 'Salvar'; toast(e.servidor ? e.message : 'Sem internet. Tente de novo.'); }
    };
    const del = s.querySelector('#mDel'); if (del) del.onclick = async () => {
      fecharFolha(true);
      try { await api('mov_apagar', { id: mv.id }); toast('Movimento apagado.', 'Desfazer', async () => { await api('mov_apagar', { id: mv.id, voltar: true }); carregarRel(); }); carregarRel(); }
      catch (e) { toast(e.servidor ? e.message : 'Sem internet. Tente de novo.'); }
    };
  });
}

function editarLimites() {
  const lim = (REL.rel?.limites || []).map(l => ({ ...l }));
  const html = '<h2 id="shT">Limites do mês</h2><p class="meta">Quanto você quer gastar no máximo em cada categoria. Deixe vazio para tirar.</p>' +
    lim.map((l, i) => '<label class="f row-l"><span>' + esc(l.categoria) + '</span><input data-li="' + i + '" inputmode="decimal" value="' + valBR(l.limite) + '"></label>').join('') +
    '<div class="row2"><label class="f"><span>Nova categoria</span><input id="lnC" list="lnCats" placeholder="Ex.: Casa"><datalist id="lnCats">' + CATS.map(c => '<option value="' + esc(c) + '">').join('') + '</datalist></label><label class="f"><span>Limite</span><input id="lnV" inputmode="decimal" placeholder="0,00"></label></div>' +
    '<button class="btn" id="lOk">Salvar limites</button>';
  folha(html, s => {
    s.querySelector('#lOk').onclick = async ev => {
      const novo = [];
      s.querySelectorAll('[data-li]').forEach(inp => { const v = numBR(inp.value); if (v !== null && v > 0) novo.push({ categoria: lim[+inp.dataset.li].categoria, limite: v }); });
      const nc = s.querySelector('#lnC').value.trim(), nv = numBR(s.querySelector('#lnV').value);
      if (nc && nv) novo.push({ categoria: nc, limite: nv });
      ev.target.disabled = true; ev.target.innerHTML = '<span class="spin"></span> Salvando…';
      try { await api('rel_salvar', { chave: 'limites', valor: novo }); fecharFolha(true); toast('Limites salvos.'); await carregarRel(); }
      catch (e) { ev.target.disabled = false; ev.target.textContent = 'Salvar limites'; toast(e.servidor ? e.message : 'Sem internet. Tente de novo.'); }
    };
  });
}

function editarMeta(i) {
  const metas = (REL.rel?.metas || []).map(m => ({ ...m })), m = metas[i]; if (!m) return;
  const html = '<h2 id="shT">' + esc(m.meta) + '</h2><p class="meta">' + esc(m.nota || '') + '</p>' +
    '<div class="row2"><label class="f"><span>Já juntou</span><input id="gA" inputmode="decimal" value="' + valBR(m.atual) + '" autofocus></label><label class="f"><span>Alvo</span><input id="gV" inputmode="decimal" value="' + valBR(m.alvo) + '"></label></div>' +
    '<label class="f"><span>Prazo</span><input id="gP" value="' + esc(m.prazo || '') + '"></label><button class="btn" id="gOk">Salvar</button>';
  folha(html, s => {
    s.querySelector('#gOk').onclick = async ev => {
      m.atual = numBR(s.querySelector('#gA').value) ?? 0; m.alvo = numBR(s.querySelector('#gV').value) ?? m.alvo; m.prazo = s.querySelector('#gP').value.trim();
      ev.target.disabled = true; ev.target.innerHTML = '<span class="spin"></span> Salvando…';
      try { await api('rel_salvar', { chave: 'metas', valor: metas }); fecharFolha(true); toast('Meta salva.'); await carregarRel(); }
      catch (e) { ev.target.disabled = false; ev.target.textContent = 'Salvar'; toast(e.servidor ? e.message : 'Sem internet. Tente de novo.'); }
    };
  });
}

// ---------- Pix à vista: copiar, pagar no banco e voltar ----------
function chaveVisivel(p) {
  const d = String(p.chave).replace(/\D/g, '');
  if (/cel|tel/i.test(p.tipo || '') && (d.length === 11 || d.length === 13)) { const x = d.slice(-11); return '(' + x.slice(0, 2) + ') ' + x.slice(2, 7) + '-' + x.slice(7); }
  return p.chave;
}
function pixLinha(l, p) {
  return '<div class="pixw"><button class="pix" data-pix="' + l.id + '" aria-label="Copiar a chave Pix de ' + esc(l.nome) + '">' +
    '<span class="pi"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg></span>' +
    '<span class="pt"><b>Copiar Pix</b><span class="pk">' + esc(chaveVisivel(p)) + '</span>' + (p.nome ? '<span class="pn">' + esc(p.nome) + (p.banco ? ' · ' + esc(p.banco) : '') + '</span>' : '') + '</span></button></div>';
}
function semChaveLinha(l) {
  const c = contaDe(l);
  if (!c || c.forma !== 'pix' || c.pix_chave || !(admin() || minha(l))) return '';
  return '<div class="pixw"><button class="pix falta" data-semchave="' + c.id + '"><span class="pt"><b>Cadastrar a chave Pix</b><span class="pn">Assim ela aparece aqui para copiar</span></span></button></div>';
}
let PIX_VOLTA = ls.get('pix_volta', null), VOLTOU = false;
function marcarIdaAoBanco(id) { PIX_VOLTA = { id, t: Date.now() }; ls.set('pix_volta', PIX_VOLTA); VOLTOU = false; }
function voltaDoBanco() {
  if (!PIX_VOLTA || !VOLTOU) return '';
  const l = acharL(PIX_VOLTA.id);
  if (!l || l.status !== 'aberto' || Date.now() - PIX_VOLTA.t > 60 * 60e3) { PIX_VOLTA = null; ls.set('pix_volta', null); return ''; }
  return '<section class="volta" role="region" aria-label="Pagamento por Pix"><p>Pagou <b>' + esc(l.nome) + '</b>' + (l.valor !== null && l.valor !== undefined ? ' (' + brl(l.valor) + ')' : '') + ' no banco?</p>' +
    '<div class="vb"><button class="btn ok" id="vSim" data-paga="' + l.id + '"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7"/></svg>Paguei</button><button class="btn sec2" id="vNao">Ainda não</button></div></section>';
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && PIX_VOLTA && Date.now() - PIX_VOLTA.t > 4000) { VOLTOU = true; if (VIEW !== 'pagar') VIEW = 'pagar'; render(); }
});

// ---------- Enviar extrato: a IA lê, o Artur confere e confirma ----------
const ICO_EXT = '<svg viewBox="0 0 24 24"><path d="M7 3h7l5 5v11a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z"/><path d="M14 3v5h5M12 18v-6M9 14.5l3-3 3 3"/></svg>';
function botaoExtrato(sub) {
  if (!admin()) return '';
  return '<button class="extb" data-extrato="1">' + ICO_EXT + '<span class="tx"><b>Enviar extrato do banco</b><span>' + esc(sub || 'Marca as contas pagas e atualiza o saldo') + '</span></span><svg class="chev" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button>';
}
const b64De = blob => new Promise((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1] || ''); r.onerror = () => erro(new Error('Não consegui abrir o arquivo.')); r.readAsDataURL(blob); });
async function imagemMenor(f) {
  // prints do banco: deixa leve sem perder a leitura dos números
  try {
    const bm = await createImageBitmap(f);
    const k = Math.min(1, 1400 / bm.width, 9000 / bm.height);
    if (k >= 1 && f.size < 2.5e6 && /jpe?g|png|webp/.test(f.type)) return { mime: f.type, b64: await b64De(f) };
    const c = document.createElement('canvas'); c.width = Math.round(bm.width * k); c.height = Math.round(bm.height * k);
    c.getContext('2d').drawImage(bm, 0, 0, c.width, c.height);
    const bl = await new Promise(r => c.toBlob(r, 'image/jpeg', .86));
    return { mime: 'image/jpeg', b64: await b64De(bl) };
  } catch (e) { return { mime: f.type || 'image/jpeg', b64: await b64De(f) }; }
}
function textoDe(buf) {
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buf); } catch (e) { return new TextDecoder('windows-1252').decode(buf); }
}
async function prepararArquivos(files) {
  const arquivos = [], textos = [], nomes = [];
  for (const f of [...files].slice(0, 6)) {
    const nome = f.name || 'extrato'; nomes.push(nome);
    if (/^image\//.test(f.type) || /\.(jpe?g|png|webp|heic)$/i.test(nome)) arquivos.push({ ...(await imagemMenor(f)), nome });
    else if (f.type === 'application/pdf' || /\.pdf$/i.test(nome)) {
      if (f.size > 15e6) throw new Error('O PDF passa de 15 MB. Mande só as páginas do mês ou prints da tela.');
      const buf = await f.arrayBuffer();
      if (new TextDecoder('latin1').decode(buf).includes('/Encrypt')) throw new Error('Esse PDF tem senha, e eu não consigo abrir. Tire prints da tela do extrato ou exporte em OFX no app do banco.');
      arquivos.push({ mime: 'application/pdf', b64: await b64De(f), nome });
    } else if (/\.(ofx|qfx|csv|txt|tsv)$/i.test(nome) || /^text\/|ofx|csv/.test(f.type)) {
      if (f.size > 3e6) throw new Error('O arquivo passa de 3 MB. Exporte só o período que falta.');
      textos.push(textoDe(await f.arrayBuffer()));
    } else throw new Error('Não sei ler ' + nome + '. Mande PDF, print, OFX ou CSV.');
  }
  if (!arquivos.length && !textos.length) throw new Error('Escolha o arquivo do extrato.');
  const tam = arquivos.reduce((t, a) => t + a.b64.length, 0) + textos.join('').length;
  if (tam > 19e6) throw new Error('Os arquivos ficaram grandes demais juntos. Mande um de cada vez.');
  return { arquivos: arquivos.map(a => ({ mime: a.mime, b64: a.b64 })), texto: textos.join('\n\n'), nome: nomes.join(', ') };
}

let EXT = null, EXT_VEZ = 0;
function abrirExtrato(files) {
  if (!admin()) return;
  const html = '<h2 id="shT">Enviar extrato</h2><p class="meta">Mande o PDF do extrato, prints da tela do banco ou o arquivo OFX ou CSV. Eu leio e mostro o que muda antes de salvar qualquer coisa.</p>' +
    '<label class="btn" id="exEsc">' + ICO_EXT + 'Escolher arquivo<input type="file" id="exArq" multiple accept="application/pdf,image/*,.pdf,.ofx,.qfx,.csv,.txt" class="vh"></label>' +
    '<ul class="exdica"><li><b>C6 e BB:</b> no extrato, toque em compartilhar ou exportar e escolha PDF ou OFX.</li><li><b>Prints:</b> pode mandar até 6 de uma vez, um embaixo do outro.</li>' +
    ('launchQueue' in window || /Android/i.test(navigator.userAgent) ? '<li><b>No Android:</b> com o app instalado, o Finanças aparece no Compartilhar do app do banco.</li>' : '') + '</ul>';
  folha(html, s => {
    s.querySelector('#exArq').onchange = ev => { const f = ev.target.files; if (f && f.length) lerExtrato(f); };
  });
  if (files && files.length) lerExtrato(files);
}
async function lerExtrato(files) {
  const vez = ++EXT_VEZ;
  const s = folha('<h2 id="shT">Lendo o extrato</h2><div class="exler" role="status"><span class="spin"></span><div><b id="exPasso">Preparando o arquivo…</b><span class="mu">Pode levar até um minuto. Nada é salvo antes de você conferir.</span></div></div>');
  const passos = ['Lendo as entradas e saídas…', 'Procurando as contas em aberto…', 'Conferindo o saldo…', 'Quase lá…'];
  let i = 0; const tm = setInterval(() => { const p = $('#exPasso'); if (p && i < passos.length) p.textContent = passos[i++]; }, 6000);
  try {
    const pl = await prepararArquivos(files);
    if (vez !== EXT_VEZ) return;
    $('#exPasso') && ($('#exPasso').textContent = passos[i++]);
    const r = await api('extrato_ler', pl);
    if (vez !== EXT_VEZ || !FOLHA) return;
    previaExtrato(r, pl.nome);
  } catch (e) {
    if (vez !== EXT_VEZ || !FOLHA) return;
    s.innerHTML = '<div class="grab" aria-hidden="true"></div><h2 id="shT">Não deu para ler</h2><p class="meta">' + esc(e.message === 'Failed to fetch' ? 'Sem internet. Tente de novo quando a conexão voltar.' : e.message) + '</p>' +
      '<button class="btn" id="exDeNovo">Escolher outro arquivo</button>';
    s.querySelector('#exDeNovo').onclick = () => abrirExtrato();
  } finally { clearInterval(tm); }
}
function previaExtrato(r, nome) {
  const cont = r.contas_saldo || [];
  EXT = {
    r, nome,
    pagos: (r.pagos || []).map(p => ({ ...p, on: p.certeza === 'nome' })),
    movs: (r.movs || []).filter(m => !m.ja).map(m => ({ ...m, on: r.tipo_doc !== 'fatura_cartao' && !m.transf })),
    ja: (r.movs || []).filter(m => m.ja),
    conta: r.conta || (r.banco ? cont.filter(c => c.toLowerCase().startsWith(String(r.banco).toLowerCase())).length === 1 ? cont.find(c => c.toLowerCase().startsWith(String(r.banco).toLowerCase())) : '' : ''),
    saldoOn: !!r.saldo, faturaOn: !!(r.fatura && r.fatura.id),
  };
  desenharPrevia();
}
function desenharPrevia() {
  const { r } = EXT;
  const dsc = m => esc(m.descricao || (m.tipo === 'Entrada' ? 'Entrada' : 'Saída'));
  const tit = r.tipo_doc === 'fatura_cartao' ? 'Fatura do cartão' + (r.banco ? ' ' + r.banco : '') : 'Extrato' + (r.banco ? ' do ' + r.banco : '');
  const per = r.periodo ? (r.periodo.de === r.periodo.ate ? ddmm(r.periodo.de) : ddmm(r.periodo.de) + ' a ' + ddmm(r.periodo.ate)) : '';
  let h = '<h2 id="shT">' + esc(tit) + '</h2><p class="meta">' + [per, plural((r.movs || []).length, 'movimento', 'movimentos')].filter(Boolean).join(' · ') + '</p>';
  if (r.tipo_doc === 'outro') h += '<div class="card2">Esse arquivo não parece um extrato de banco nem uma fatura.' + (r.avisos?.length ? ' ' + esc(r.avisos[0]) : '') + '</div>';
  else if (r.avisos?.length) h += '<div class="card2 exav">' + r.avisos.map(a => '<p>' + esc(a) + '</p>').join('') + '</div>';
  // contas pagas
  if (EXT.pagos.length) {
    h += '<div class="sec"><span>Contas que este extrato pagou</span></div><div class="box exbox">' + EXT.pagos.map((p, i) =>
      '<label class="exr"><input type="checkbox" data-xp="' + i + '"' + (p.on ? ' checked' : '') + '><span class="tx"><span class="nm">' + esc(p.nome) + (p.quem && p.quem !== eu()?.quem ? ' <span class="tag">' + esc(p.quem) + '</span>' : '') + '</span><span class="sub">pago em ' + ddmm(p.pago_em) +
      (p.certeza === 'valor' ? ' · <span class="tag am">mesmo valor, confira</span>' : '') + '</span></span><b class="v">' + brl(p.valor_pago) + '</b></label>').join('') + '</div>';
  }
  // saldo
  if (r.saldo) {
    const cont = r.contas_saldo || [];
    h += '<div class="sec"><span>Saldo no fim do extrato</span></div><div class="box exbox"><label class="exr"><input type="checkbox" id="xSal"' + (EXT.saldoOn ? ' checked' : '') + '><span class="tx"><span class="nm">Atualizar o saldo</span><span class="sub">em ' + ddmm(r.saldo.data) + '</span></span><b class="v ' + (r.saldo.valor < 0 ? 'neg' : '') + '">' + brl(r.saldo.valor) + '</b></label>' +
      '<label class="f exconta"><span>De qual conta é este extrato?</span><select id="xConta"><option value="">Escolha a conta</option>' + cont.map(c => '<option' + (c === EXT.conta ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></label></div>';
  }
  // fatura do cartão
  if (r.fatura) {
    const f = r.fatura;
    h += '<div class="sec"><span>Fatura</span></div><div class="box exbox">' + (f.id
      ? '<label class="exr"><input type="checkbox" id="xFat"' + (EXT.faturaOn ? ' checked' : '') + '><span class="tx"><span class="nm">Valor de ' + esc(f.nome) + '</span><span class="sub">' + (f.valor_antes !== null && f.valor_antes !== undefined ? 'estava ' + brl(f.valor_antes) : 'estava sem valor') + (f.vencimento ? ' · vence ' + ddmm(f.vencimento) : '') + '</span></span><b class="v">' + brl(f.total) + '</b></label>'
      : '<div class="exr"><span class="tx"><span class="nm">Total da fatura</span><span class="sub">' + (f.vencimento ? 'vence ' + ddmm(f.vencimento) + ' · ' : '') + 'não achei essa conta em Pagar</span></span><b class="v">' + brl(f.total) + '</b></div>') + '</div>';
  }
  // movimentos
  if (EXT.movs.length) {
    const nOn = EXT.movs.filter(m => m.on).length;
    h += '<div class="sec"><span>Movimentos novos</span><button class="ct exall" id="xTodos">' + (nOn === EXT.movs.length ? 'Desmarcar todos' : 'Marcar todos') + '</button></div>';
    if (r.tipo_doc === 'fatura_cartao') h += '<p class="mu exnota">São as compras do cartão. Elas vêm desmarcadas porque o pagamento da fatura já entra nos gastos.</p>';
    h += '<div class="box exbox">' + EXT.movs.map((m, i) => '<div class="exr exm"><input type="checkbox" data-xm="' + i + '" id="xm' + i + '"' + (m.on ? ' checked' : '') + ' aria-label="Salvar ' + dsc(m) + '"><label for="xm' + i + '" class="tx"><span class="nm">' + dsc(m) + '</span><span class="sub">' + ddmm(m.data) + (m.meio ? ' · ' + esc(m.meio) : '') + (m.transf ? ' · entre suas contas' : '') + '</span></label>' +
      '<span class="exd"><b class="v ' + (m.tipo === 'Entrada' ? 'pos' : '') + '">' + (m.tipo === 'Entrada' ? '+ ' : '− ') + brl(m.valor) + '</b><select class="excat" data-xc="' + i + '" aria-label="Categoria">' + CATS_EXT.map(c => '<option' + (c === m.categoria ? ' selected' : '') + '>' + esc(c) + '</option>').join('') + '</select></span></div>').join('') + '</div>';
  }
  if (EXT.ja.length) h += '<details class="exja"><summary>' + plural(EXT.ja.length, 'movimento já estava', 'movimentos já estavam') + ' no app</summary><div class="box exbox">' + EXT.ja.map(m => '<div class="exr"><span class="tx"><span class="nm">' + dsc(m) + '</span><span class="sub">' + ddmm(m.data) + '</span></span><b class="v">' + (m.tipo === 'Entrada' ? '+ ' : '− ') + brl(m.valor) + '</b></div>').join('') + '</div></details>';
  const n = contarExtrato();
  const vazio = !EXT.pagos.length && !EXT.movs.length && !r.saldo && !(r.fatura && r.fatura.id);
  h += vazio ? '<p class="mu exnota">Nada novo para salvar: tudo o que está nesse extrato já estava no app.</p><button class="btn sec2" id="xFechar">Fechar</button>'
    : '<div class="exfim"><button class="btn" id="xOk"' + (n ? '' : ' disabled') + '>' + (n ? 'Salvar ' + plural(n, 'mudança', 'mudanças') : 'Marque o que quer salvar') + '</button><button class="btn sec2" id="xFechar">Cancelar</button></div>';
  const s = FOLHA ? $('#sheet') : null;
  const top = s ? s.scrollTop : 0;
  folha(h, s => {
    s.scrollTop = top;
    s.querySelectorAll('[data-xp]').forEach(c => c.onchange = () => { EXT.pagos[c.dataset.xp].on = c.checked; atualizarBotaoExtrato(); });
    s.querySelectorAll('[data-xm]').forEach(c => c.onchange = () => { EXT.movs[c.dataset.xm].on = c.checked; atualizarBotaoExtrato(); });
    s.querySelectorAll('[data-xc]').forEach(c => c.onchange = () => { EXT.movs[c.dataset.xc].categoria = c.value; });
    const xs = s.querySelector('#xSal'); if (xs) xs.onchange = () => { EXT.saldoOn = xs.checked; atualizarBotaoExtrato(); };
    const xc = s.querySelector('#xConta'); if (xc) xc.onchange = () => { EXT.conta = xc.value; atualizarBotaoExtrato(); };
    const xf = s.querySelector('#xFat'); if (xf) xf.onchange = () => { EXT.faturaOn = xf.checked; atualizarBotaoExtrato(); };
    const xt = s.querySelector('#xTodos'); if (xt) xt.onclick = () => { const v = EXT.movs.some(m => !m.on); EXT.movs.forEach(m => m.on = v); desenharPrevia(); };
    s.querySelector('#xFechar').onclick = () => fecharFolha(true);
    const ok = s.querySelector('#xOk'); if (ok) ok.onclick = aplicarExtrato;
    atualizarBotaoExtrato();
  });
}
const CATS_EXT = [...CATS, 'Transferência entre contas'];
function contarExtrato() {
  return EXT.pagos.filter(p => p.on).length + EXT.movs.filter(m => m.on).length + (EXT.r.saldo && EXT.saldoOn && EXT.conta ? 1 : 0) + (EXT.r.fatura?.id && EXT.faturaOn ? 1 : 0);
}
function atualizarBotaoExtrato() {
  const b = $('#xOk'); if (!b) return;
  const n = contarExtrato();
  b.disabled = !n; b.textContent = n ? 'Salvar ' + plural(n, 'mudança', 'mudanças') : 'Marque o que quer salvar';
  const t = $('#xTodos'); if (t) t.textContent = EXT.movs.every(m => m.on) ? 'Desmarcar todos' : 'Marcar todos';
  if (EXT.r.saldo && EXT.saldoOn && !EXT.conta) b.textContent = 'Escolha de qual conta é o extrato';
  if (EXT.r.saldo && EXT.saldoOn && !EXT.conta) b.disabled = true;
}
async function aplicarExtrato(ev) {
  const b = ev.currentTarget; b.disabled = true; b.innerHTML = '<span class="spin"></span> Salvando…';
  const pagoDe = EXT.conta || ULT_PAGO_DE;
  const d = {
    nome: [EXT.r.banco, EXT.conta].filter(Boolean).join(' · ') || 'extrato',
    pagos: EXT.pagos.filter(p => p.on).map(p => ({ id: p.id, valor_pago: p.valor_pago, pago_em: p.pago_em, pago_de: pagoDe })),
    movs: EXT.movs.filter(m => m.on).map(m => ({ data: m.data, tipo: m.tipo, descricao: m.descricao, categoria: m.categoria, valor: m.valor, meio: m.meio })),
    saldo: EXT.r.saldo && EXT.saldoOn && EXT.conta ? { conta: EXT.conta, saldo: EXT.r.saldo.valor, data: EXT.r.saldo.data } : null,
    fatura: EXT.r.fatura?.id && EXT.faturaOn ? { id: EXT.r.fatura.id, valor: EXT.r.fatura.total } : null,
  };
  try {
    const r = await api('extrato_aplicar', d);
    const dz = r.desfazer || {};
    const partes = [];
    if (dz.pagos?.length) partes.push(plural(dz.pagos.length, 'conta paga', 'contas pagas'));
    if (dz.movs?.length) partes.push(plural(dz.movs.length, 'movimento', 'movimentos'));
    if (dz.saldo) partes.push('saldo do ' + dz.saldo.conta);
    if (dz.fatura) partes.push('valor da fatura');
    fecharFolha(true); vib([10, 40, 14]);
    toast(partes.length ? 'Salvo: ' + partes.join(', ').replace(/, ([^,]*)$/, ' e $1') + '.' : 'Nada mudou: já estava tudo no app.', partes.length ? 'Desfazer' : null, async () => {
      try { await api('extrato_desfazer', { d: dz }); toast('Voltei como estava antes do extrato.'); } catch (e) { toast('Não consegui desfazer: ' + e.message); }
      await carregar(); if (admin()) carregarRel(true);
    });
    EXT = null;
    await carregar(); if (admin()) carregarRel();
  } catch (e) {
    b.disabled = false; atualizarBotaoExtrato();
    toast(e.servidor ? e.message : 'Sem internet. Tente de novo.');
  }
}
// arquivos que chegaram pelo Compartilhar do Android (o service worker guarda)
async function arquivosCompartilhados() {
  try {
    const c = await caches.open('financas-compartilhado');
    const ks = await c.keys(); const fs = [];
    for (const k of ks) { const r = await c.match(k); const bl = await r.blob(); fs.push(new File([bl], decodeURIComponent(r.headers.get('x-nome') || 'extrato'), { type: bl.type || r.headers.get('content-type') || '' })); await c.delete(k); }
    return fs;
  } catch (e) { return []; }
}
document.addEventListener('click', ev => { const b = ev.target.closest && ev.target.closest('[data-extrato]'); if (b) abrirExtrato(); });

// ---------- tudo tocável: cada número, gráfico e linha abre o detalhe ----------
// quem lê é o próprio Artur: fala com ele ("suas contas")
function dA(t) { return eu()?.quem !== 'Artur' ? t : t.replace(/\bas contas do Artur\b/g, 'as suas contas').replace(/\bContas do Artur\b/g, 'Suas contas').replace(/\bcontas do Artur\b/g, 'suas contas').replace(/\bconta do Artur\b/g, 'sua conta'); }
const CHEV = '<svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
let PILHA = [], CUR = null, ABRINDO = null;
function abre(fn) { PILHA = []; CUR = fn; ABRINDO = fn; try { fn(); } finally { ABRINDO = null; } }
function sub(fn) { if (FOLHA && CUR) PILHA.push(CUR); CUR = fn; ABRINDO = fn; try { fn(); } finally { ABRINDO = null; } }
function voltarFolha() { const f = PILHA.pop(); if (!f) return fecharFolha(true); CUR = f; ABRINDO = f; try { f(); } finally { ABRINDO = null; } }
function refazFolha() { if (FOLHA && CUR) { ABRINDO = CUR; try { CUR(); } finally { ABRINDO = null; } } }
let FECH = new Set(ls.get('fech', []));

// linhas que vão dentro das folhas
function rowL(l) {
  const pago = l.status === 'pago', h = hoje();
  const v = pago ? (l.valor_pago ?? l.valor) : l.valor;
  const st = pago ? 'paga ' + ddmm(l.pago_em) + (l.pago_de && l.pago_de !== 'Cartão' ? ' · ' + l.pago_de : '') : l.status === 'conferir' ? 'sem comprovante' : l.vencimento < h ? 'venceu ' + quando(l.vencimento) : l.vencimento === h ? 'vence hoje' : quando(l.vencimento);
  const cls = pago ? 'ok' : l.status === 'conferir' ? 'am' : l.vencimento < h ? 'rd' : l.vencimento === h ? 'am' : '';
  return '<button class="dl" data-lanc="' + l.id + '"><span class="dd ' + cls + '" aria-hidden="true">' + Number(l.vencimento.slice(8, 10)) + '</span><span class="tx"><span class="nm">' + esc(l.nome) + '</span><span class="sub"><span class="' + (cls ? 'tx-' + cls : '') + '">' + esc(st) + '</span>' + (l.quem && FILTRO === 'todas' ? '<span>' + esc(l.quem) + '</span>' : '') + '</span></span><span class="v' + (pago ? ' pg' : '') + '">' + brl(v) + '</span>' + CHEV + '</button>';
}
function rowM(m) {
  return '<button class="dl" data-movd="' + m.id + '"><span class="dd" aria-hidden="true">' + Number(m.data.slice(8, 10)) + '</span><span class="tx"><span class="nm">' + esc(m.descricao || 'Sem descrição') + '</span><span class="sub"><span>' + esc(m.categoria || 'Outros') + '</span>' + (m.meio ? '<span>' + esc(m.meio) + '</span>' : '') + '</span></span><span class="v ' + (m.tipo === 'Entrada' ? 'pos' : '') + '">' + (m.tipo === 'Entrada' ? '+ ' : '− ') + brl(m.valor) + '</span>' + CHEV + '</button>';
}
function lista(itens, fn, vazio) { return '<div class="box dlb">' + (itens.length ? itens.map(fn).join('') : '<div class="vazio">' + esc(vazio || 'Nada aqui.') + '</div>') + '</div>'; }
// barras que se tocam: rows = [{n, v, a: 'data-cat="x"', s: 'texto pequeno'}]
function barrasT(rows, tot, cls) {
  const mx = Math.max(1, ...rows.map(r => r.v));
  return '<div class="cb">' + rows.map((r, i) => {
    const w = Math.max(1.5, r.v / mx * 100).toFixed(1);
    const tag = r.a ? 'button' : 'div';
    return '<' + tag + ' class="cbr' + (r.a ? ' tq' : '') + '" ' + (r.a || '') + ' style="--i:' + i + '"><span class="cbn">' + esc(r.n) + '</span><span class="cbt"><i class="' + (cls || '') + '" style="--w:' + w + '%"></i></span><span class="cbv">' + brl(r.v) + (r.s ? '<small>' + esc(r.s) + '</small>' + (r.s2 ? '<small class="s2">' + esc(r.s2) + '</small>' : '') : tot ? '<small>' + Math.round(r.v / tot * 100) + '%</small>' : '') + '</span></' + tag + '>';
  }).join('') + '</div>';
}
// conta de chegar: linhas com sinal e o resultado
function eqConta(linhas, rot, v) {
  return '<div class="box eq">' + linhas.map(x => '<' + (x.a ? 'button' : 'div') + ' class="eql' + (x.a ? ' tq' : '') + '" ' + (x.a || '') + '><span>' + esc(x.n) + (x.s ? '<small>' + esc(x.s) + '</small>' : '') + '</span><b class="num ' + (x.cls || '') + '">' + x.v + '</b>' + (x.a ? CHEV : '') + '</' + (x.a ? 'button' : 'div') + '>').join('') +
    '<div class="eql tot"><span>' + esc(rot) + '</span><b class="num ' + (v < 0 ? 'neg' : '') + '">' + brl(v) + '</b></div></div>';
}
function cab(tit, meta, v, cls) { return '<h2 id="shT">' + esc(tit) + '</h2>' + (meta ? '<p class="meta">' + meta + '</p>' : '') + (v !== undefined ? '<div class="bigv ' + (cls || '') + '">' + brl(v) + '</div>' : ''); }
const secF = (t, d) => '<div class="sec sf"><span>' + esc(t) + '</span>' + (d ? '<span class="ct">' + d + '</span>' : '') + '</div>';

// ---------- detalhes da tela Pagar ----------
const FORMAS = l => ehCartao(l) ? 'No cartão' : ehDebito(l) ? 'Débito automático' : /boleto/i.test(l.forma || '') ? 'Boleto' : (pixDe(l) || /pix/i.test(l.forma || '')) ? 'Pix' : 'Outro jeito';
function porChave(itens, k, val) { const o = {}; itens.forEach(x => { const c = k(x); o[c] = (o[c] || 0) + Number(val(x) || 0); }); return Object.entries(o).map(([n, v]) => ({ n, v: r2(v) })).sort((a, b) => b.v - a.v); }
function abertosVis() { return itensVisiveis().filter(l => l.status === 'aberto').sort((a, b) => a.vencimento.localeCompare(b.vencimento) || a.nome.localeCompare(b.nome)); }
function pagasVis() { return itensVisiveis().filter(l => l.status === 'pago' && l.mes === MES).sort((a, b) => (b.pago_em || '').localeCompare(a.pago_em || '')); }
const DET = {
  falta() {
    const ab = abertosVis(), tot = soma(ab, l => l.valor), h = hoje();
    const atr = ab.filter(l => l.vencimento < h), sv = ab.filter(l => l.valor === null || l.valor === undefined);
    let x = cab('Falta pagar', plural(ab.length, 'conta', 'contas') + ' em aberto' + (atr.length ? ' · <b class="neg">' + plural(atr.length, 'atrasada', 'atrasadas') + '</b>' : '') + (sv.length ? ' · ' + plural(sv.length, 'sem valor', 'sem valor') : ''), tot);
    const pq = porChave(ab, l => l.quem, l => l.valor);
    if (pq.length > 1) x += secF('Por pessoa') + '<div class="box pad">' + barrasT(pq.map(r => ({ ...r, a: 'data-pq="' + esc(r.n) + '"' })), tot) + '</div>';
    const pf = porChave(ab, FORMAS, l => l.valor);
    if (pf.length > 1) x += secF('Como vai ser pago') + '<div class="box pad">' + barrasT(pf, tot) + '</div>';
    x += secF('Por vencimento', brl(tot)) + lista(ab, rowL, 'Nenhuma conta em aberto.');
    folha(x);
  },
  pagas() {
    const pa = pagasVis(), tot = soma(pa, l => l.valor_pago ?? l.valor);
    let x = cab('Pagas em ' + nomeMes(MES), plural(pa.length, 'conta paga', 'contas pagas'), tot);
    const pd = porChave(pa, l => l.pago_de || 'Sem conta marcada', l => l.valor_pago ?? l.valor);
    if (pd.length) x += secF('Saiu de qual conta') + '<div class="box pad">' + barrasT(pd, tot) + '</div>';
    x += secF('Da mais recente para a mais antiga') + lista(pa, rowL, 'Nada pago ainda neste mês.');
    folha(x);
  },
  sobra() {
    const pag = (S.saldos || []).filter(s => s.pagavel && s.saldo !== null);
    const disp = dispHoje(), fa = faltaArturHoje(), sai = soma(fa, l => l.valor);
    let x = cab('Sobra no fim do mês', dA('Saldo de hoje nas contas do dia a dia menos as contas do Artur que ainda vão sair delas neste mês. As do cartão entram na fatura.'), disp - sai, disp - sai < 0 ? 'neg' : '');
    x += eqConta([...pag.map(s => ({ n: s.conta, s: 'extrato de ' + ddmm(s.data), v: brl(saldoEstimado(s)), cls: saldoEstimado(s) < 0 ? 'neg' : '', a: 'data-sald="' + esc(s.conta) + '"' })), { n: 'Falta pagar das contas', s: plural(fa.length, 'conta', 'contas') + ', fora o cartão', v: '− ' + brl(sai), a: 'data-det="contasArtur"' }], 'Sobra no fim do mês', disp - sai);
    if (admin()) x += botaoExtrato('Atualiza o saldo e marca as contas pagas');
    folha(x);
  },
  contasArtur() {
    const fa = faltaArturHoje(), tot = soma(fa, l => l.valor);
    folha(cab(dA('Contas do Artur em aberto'), 'Até o fim do mês, fora o que vai no cartão.', tot) + lista(fa, rowL, 'Nenhuma conta em aberto.'));
  },
  fixas() {
    const cs = (S.contas || []), tot = soma(cs, c => c.valor);
    let x = cab('Contas fixas', plural(cs.length, 'conta que se repete', 'contas que se repetem') + ' todo mês', tot);
    const pq = porChave(cs, c => c.quem, c => c.valor);
    if (pq.length > 1) x += secF('Por pessoa') + '<div class="box pad">' + barrasT(pq, tot) + '</div>';
    const pf = porChave(cs, c => ({ pix: 'Pix', boleto: 'Boleto', debito: 'Débito automático', cartao: 'No cartão' }[c.forma] || 'Outro jeito'), c => c.valor);
    x += secF('Como são pagas') + '<div class="box pad">' + barrasT(pf, tot) + '</div>';
    const pc = porChave(cs.filter(c => c.categoria), c => c.categoria, c => c.valor);
    if (pc.length > 1) x += secF('Por categoria') + '<div class="box pad">' + barrasT(pc, tot) + '</div>';
    folha(x);
  },
  // ---------- Resumo ----------
  fecha() {
    const mov = movMes(), ent = soma(mov.filter(m => m.tipo === 'Entrada'), m => m.valor), sai = soma(mov.filter(m => m.tipo === 'Saída'), m => m.valor);
    const fa = faltaArtur(), ft = soma(fa, l => l.valor), passou = MES < mesDe(hoje());
    folha(cab('Resultado do mês', passou ? 'Entrou menos saiu.' : 'Entrou menos saiu, já contando o que falta pagar. Sem contar cachês que ainda vão entrar.') +
      eqConta([{ n: 'Entradas', s: plural(mov.filter(m => m.tipo === 'Entrada').length, 'lançamento', 'lançamentos'), v: '+ ' + brl(ent), cls: 'pos', a: 'data-tipo="Entrada"' },
        { n: 'Saídas', s: plural(mov.filter(m => m.tipo === 'Saída').length, 'lançamento', 'lançamentos'), v: '− ' + brl(sai), a: 'data-tipo="Saída"' },
        ...(passou ? [] : [{ n: 'Falta pagar', s: plural(fa.length, 'conta', 'contas') + ', fora o cartão (entra na fatura)', v: '− ' + brl(ft), a: 'data-det="faltaArtur"' }])], 'Resultado do mês', ent - sai - (passou ? 0 : ft)));
  },
  faltaArtur() {
    const fa = faltaArturTudo(), sa = fa.filter(l => !ehCartao(l)), ca = fa.filter(ehCartao);
    folha(cab('Falta pagar', dA('Contas do Artur em aberto neste mês.') + (ca.length ? ' As do cartão entram na fatura.' : ''), soma(fa, l => l.valor)) +
      (ca.length ? secF('Saem das contas', brl(soma(sa, l => l.valor))) : '') + lista(sa, rowL, 'Nada em aberto.') +
      (ca.length ? secF('No cartão', brl(soma(ca, l => l.valor))) + lista(ca, rowL, '') : ''));
  },
  conferir() { const cf = (S?.lanc || []).filter(l => !l.apagado && l.status === 'conferir'); folha(cab('Sem comprovante', 'Contas de meses passados que não sei se foram pagas. Toque para marcar.', soma(cf, l => l.valor)) + lista(cf, rowL, 'Nada para conferir.')); },
  parcelas() {
    const pc = parcelasCartao(); if (!pc) return;
    const linha = i => '<div class="sl"><span class="tx"><span class="nm">' + esc(i.descricao) + (i.confirmar ? ' <span class="tag am">a confirmar</span>' : '') + '</span>' +
      (i.oque ? '<span class="sub mu">' + esc(i.oque) + '</span>' : '') +
      '<span class="sub">parcela ' + i.ja + ' de ' + i.total + ' · ' + (i.faltam ? 'faltam ' + i.faltam + ' · termina em ' + esc(i.fimNm) : 'última') + '</span><span class="sub"><b>' + (i.custo_zero ? 'custo zero' : 'resta ' + brl(i.resta)) + '</b></span></span>' +
      '<span class="v">' + brl(i.valor) + '</span></div>';
    folha(cab('Parcelas no cartão', esc(pc.cartao) + ' · ' + plural(pc.casa.length, 'compra', 'compras') + ' da casa', pc.resta) +
      secF('Por fatura', 'só da casa') + barrasT(pc.meses.map(m => ({ n: m.nm, v: m.v, s: plural(m.n, 'compra', 'compras'), s2: m.vo ? '+ ' + brl(m.vo) + ' ' + m.quemO : '' })), 0, 'am') +
      secF('Compras da casa', 'por mês') + '<div class="box">' + pc.casa.map(linha).join('') + '</div>' +
      pc.outros.map(o => secF('Quem paga é ' + o.quem, 'a receber ' + brl(o.resta)) + '<div class="box">' + o.itens.map(linha).join('') + '<p class="mu nota pad2">Passa no seu cartão, mas não é despesa da casa: ' + esc(o.quem) + ' te paga ' + brl(o.mes) + ' por mês até ' + esc(o.fim) + '.</p></div>').join('') +
      (pc.zero.length ? secF('Sem custo', '') + '<div class="box">' + pc.zero.map(linha).join('') + '</div>' : '') +
      (pc.nota ? '<p class="mu nota">' + esc(pc.nota) + '</p>' : ''));
  },
  tcross() {
    const tc = REL?.rel?.tcross; if (!tc) return;
    const falta = tc.parcelas_total - tc.parcelas_pagas;
    folha(cab('Quitar o T-Cross', tc.parcelas_pagas + ' de ' + tc.parcelas_total + ' parcelas pagas · termina em ' + esc(tc.termina)) +
      eqConta([{ n: 'Parcelas que faltam', s: plural(falta, 'parcela', 'parcelas') + ' de ' + brl(tc.parcela), v: brl(falta * tc.parcela) }, { n: 'Desconto de juros', v: '− ' + brl(tc.desconto_quitacao), cls: 'pos' }], 'Quitar hoje' + (tc.simulado_em ? ' (simulação de ' + tc.simulado_em.slice(0, 5) + ')' : ''), tc.quitacao_hoje));
  },
};
// parcelas do cartão: guardadas pela fatura de referência; parcela de cada mês = atual + meses depois dela
function parcelasCartao() {
  const p = REL?.rel?.parcelas; if (!p || !Array.isArray(p.itens) || !p.itens.length) return null;
  const base = mesDe(hoje()) > p.ref ? mesDe(hoje()) : p.ref;
  const dif = (a, b) => (Number(a.slice(0, 4)) - Number(b.slice(0, 4))) * 12 + Number(a.slice(5, 7)) - Number(b.slice(5, 7));
  const nmM = m => nomeMesCurto(m) + (m.slice(0, 4) !== base.slice(0, 4) ? '/' + m.slice(2, 4) : '');
  const nmF = m => nomeMesCurto(m) + '/' + m.slice(2, 4);
  const todos = p.itens.map(i => {
    const ja = Math.min(i.total, i.atual + dif(base, p.ref)); // parcela da fatura do mês base
    const fim = somaMes(p.ref, i.total - i.atual);
    const faltam = Math.max(0, i.total - ja);
    return { ...i, ja, fim, fimNm: nmF(fim), faltam, resta: i.custo_zero ? 0 : r2(faltam * i.valor) };
  }).filter(i => i.faltam > 0);
  const ord = a => a.sort((x, y) => y.resta - x.resta || y.valor - x.valor);
  const casa = ord(todos.filter(i => !i.quem && !i.custo_zero)), zero = todos.filter(i => i.custo_zero);
  const fora = todos.filter(i => i.quem && !i.custo_zero);
  const outros = [...new Set(fora.map(i => i.quem))].map(q => {
    const it = fora.filter(i => i.quem === q), fim = it.map(i => i.fim).sort().pop();
    return { quem: q, itens: it, nomes: it.map(i => i.descricao).join(' e '), mes: r2(soma(it, i => i.valor)), resta: r2(soma(it, i => i.resta)), fim: nmF(fim) };
  });
  const meses = [];
  for (let k = 1; k <= 24; k++) {
    const m = somaMes(base, k), ds = casa.filter(i => m <= i.fim), dos = fora.filter(i => m <= i.fim);
    if (!ds.length && !dos.length) break;
    meses.push({ m, nm: nmM(m), v: r2(soma(ds, i => i.valor)), n: ds.length, vo: r2(soma(dos, i => i.valor)), quemO: [...new Set(dos.map(i => i.quem))].join(' e ') });
  }
  const fimCasa = casa.map(i => i.fim).sort().pop();
  return { ...p, casa, zero, outros, meses, ultimo: fimCasa ? nmF(fimCasa) : '', resta: r2(soma(casa, i => i.resta)) };
}
function faltaArturHoje() { const h = hoje(); return (S.lanc || []).filter(l => !l.apagado && l.status === 'aberto' && l.quem === 'Artur' && !ehCartao(l) && (l.mes === mesDe(h) || l.vencimento < h)).sort((a, b) => a.vencimento.localeCompare(b.vencimento)); }
const movMes = () => (REL?.mov || []).filter(m => mesDe(m.data) === MES);

function detSaldo(conta) {
  const s0 = (S.saldos || []).find(s => s.conta === conta); if (!s0) return;
  const est = saldoEstimado(s0), pd = pagosDepoisDe(s0);
  let x = cab(conta, s0.saldo === null ? 'Ainda sem saldo informado.' : 'Estimado para hoje', est === null ? undefined : est, est < 0 ? 'neg' : '');
  if (s0.saldo !== null) x += eqConta([{ n: 'Saldo do extrato', s: ddmm(s0.data) + (s0.fonte ? ' · ' + s0.fonte : ''), v: brl(s0.saldo), cls: s0.saldo < 0 ? 'neg' : '' }, ...pd.map(p => ({ n: p.nome, s: 'pago ' + ddmm(p.pago_em), v: '− ' + brl(p.valor_pago), a: acharL(p.id) ? 'data-lanc="' + p.id + '"' : '' }))], 'Estimado hoje', est);
  if (!s0.pagavel) x += '<p class="mu nota">Reserva: fica fora da conta de quanto sobra.</p>';
  if (admin()) x += '<div class="btns"><button class="btn sec2" id="dsAt">Informar saldo</button><button class="btn sec2" data-extrato="1">' + ICO_EXT + 'Extrato</button></div>';
  if (admin()) x += secF('Agência e conta') + '<div class="card2 bk" id="dsBk">' + (BANCO ? htmlBanco(conta) : '<div class="mu">Abrindo…</div>') + '</div>';
  const mA = mesDe(hoje()), sai = saiDaConta(conta);
  if (sai.length) x += secF('Sai desta conta em ' + nomeMesCurto(mA), brl(soma(sai, l => l.status === 'pago' ? (l.valor_pago ?? l.valor) : l.valor))) + lista(sai, rowL);
  if (conta === 'BB conta corrente') {
    const cart = (S.lanc || []).filter(l => !l.apagado && l.quem === 'Artur' && l.mes === mA && ehCartao(l)).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
    if (cart.length) x += secF('No cartão Ourocard em ' + nomeMesCurto(mA), brl(soma(cart, l => l.status === 'pago' ? (l.valor_pago ?? l.valor) : l.valor))) + lista(cart, rowL) + '<p class="mu nota">Essas contas vão para a fatura do cartão BB, que é paga por esta conta.</p>';
  }
  folha(x, s => { const b = s.querySelector('#dsAt'); if (b) b.onclick = () => sub(() => editarSaldo(conta)); if (admin()) ligarBanco(conta, s); });
}
// contas do mês que saem desta conta: as já pagas por ela e as de débito automático em aberto (débito cai no BB)
function saiDaConta(conta) {
  const mA = mesDe(hoje());
  return (S.lanc || []).filter(l => !l.apagado && l.mes === mA && !ehCartao(l) && (l.status === 'pago' ? l.pago_de === conta : l.quem === 'Artur' && ehDebito(l) && conta === 'BB conta corrente')).sort((a, b) => a.vencimento.localeCompare(b.vencimento));
}

// ---------- agência e conta (só o Artur; fica só no banco do app, nunca no aparelho) ----------
let BANCO = null;
async function apiBanco(d) {
  const r = await fetch(API + '-banco', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo: COD, ...d }) });
  const j = await r.json().catch(() => ({ erro: 'Sem resposta do servidor' }));
  if (j.erro) { const e = new Error(j.erro); e.servidor = true; throw e; }
  BANCO = j.contas || []; return BANCO;
}
const dadosDe = conta => (BANCO || []).find(b => b.conta === conta);
function htmlBanco(conta) {
  const b = dadosDe(conta);
  if (!b || (!b.agencia && !b.numero)) return '<div class="mu" style="font-size:.92rem">Guarde a agência e o número desta conta para copiar quando precisar.</div><button class="btn bkn" id="bkEd">Guardar agência e conta</button>';
  const lin = (rot, v, k) => v ? '<div class="bkl"><span class="tx"><span class="l">' + rot + '</span><span class="k">' + esc(v) + '</span></span><button class="btn sec2 bkc" data-bkc="' + k + '" aria-label="Copiar ' + rot.toLowerCase() + '">Copiar</button></div>' : '';
  return (b.banco ? '<div class="l">' + esc(b.banco) + '</div>' : '') + lin('Agência', b.agencia, 'agencia') + lin('Conta', b.numero, 'numero') +
    ((b.agencia && b.numero) ? '<button class="btn sec2 bkc bkt" data-bkc="tudo">Copiar agência e conta</button>' : '') +
    '<button class="btn lnk bkm" id="bkEd">Mudar agência ou conta</button>';
}
function ligarBanco(conta, s) {
  const el = s.querySelector('#dsBk'); if (!el) return;
  const pinta = () => {
    el.innerHTML = htmlBanco(conta);
    el.querySelectorAll('[data-bkc]').forEach(bt => bt.onclick = async () => {
      const b = dadosDe(conta) || {}, k = bt.dataset.bkc;
      const v = k === 'tudo' ? [b.banco, 'Agência ' + b.agencia, 'Conta ' + b.numero].filter(Boolean).join('\n') : b[k];
      if (!v) return;
      const ok = await copiar(v); vib(6);
      toast(ok ? (k === 'agencia' ? 'Agência copiada.' : k === 'numero' ? 'Conta copiada.' : 'Agência e conta copiadas.') : 'Não consegui copiar.');
    });
    const e = el.querySelector('#bkEd'); if (e) e.onclick = () => sub(() => editarBanco(conta));
  };
  if (BANCO) pinta();
  apiBanco({ acao: 'ver' }).then(() => { if (s.contains(el)) pinta(); }).catch(() => { if (!BANCO && s.contains(el)) el.innerHTML = '<div class="mu">Não consegui abrir agora. Feche e abra de novo.</div>'; });
}
function editarBanco(conta) {
  const b = dadosDe(conta) || {};
  const bp = b.banco || (/^bb/i.test(conta) ? 'Banco do Brasil' : /c6/i.test(conta) ? 'C6 Bank' : '');
  const html = '<h2 id="shT">Agência e conta</h2><p class="meta">' + esc(conta) + ' · fica guardado no app, e só você vê</p>' +
    '<label class="f"><span>Banco</span><input id="bkB" value="' + esc(bp) + '" autocomplete="off" maxlength="40"></label>' +
    '<div class="row2"><label class="f"><span>Agência</span><input id="bkA" value="' + esc(b.agencia || '') + '" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20" autofocus></label>' +
    '<label class="f"><span>Conta</span><input id="bkN" value="' + esc(b.numero || '') + '" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="20"></label></div>' +
    '<p class="mu" style="font-size:.84rem;margin:0">Escreva com o dígito, do jeito que está no app do banco.</p>' +
    '<button class="btn" id="bkOk">Guardar</button>';
  folha(html, s => {
    s.querySelector('#bkOk').onclick = async ev => {
      const ag = s.querySelector('#bkA').value.trim(), nu = s.querySelector('#bkN').value.trim();
      const ruim = v => v && !/^[0-9xX.\- ]{1,20}$/.test(v);
      if (ruim(ag) || ruim(nu)) { toast('Use só números, X, ponto ou hífen.'); return; }
      ev.target.disabled = true; ev.target.innerHTML = '<span class="spin"></span> Guardando…';
      try { await apiBanco({ acao: 'salvar', conta, banco: s.querySelector('#bkB').value.trim(), agencia: ag, numero: nu }); toast('Agência e conta guardadas.'); voltarFolha(); }
      catch (e) { ev.target.disabled = false; ev.target.textContent = 'Guardar'; toast(e.servidor ? e.message : 'Sem internet. Tente de novo.'); }
    };
  });
}

function detTipo(tipo) {
  const mov = movMes().filter(m => m.tipo === tipo).sort((a, b) => b.data.localeCompare(a.data)), tot = soma(mov, m => m.valor);
  const cats = porChave(mov, m => m.categoria || 'Outros', m => m.valor);
  folha(cab(tipo === 'Entrada' ? 'Entradas de ' + nomeMesCurto(MES) : 'Saídas de ' + nomeMesCurto(MES), plural(mov.length, 'lançamento', 'lançamentos'), tot, tipo === 'Entrada' ? 'pos' : '') +
    (cats.length ? secF('Por categoria') + '<div class="box pad">' + barrasT(cats.map(c => ({ ...c, a: 'data-cat="' + esc(c.n) + '" data-ct="' + tipo + '"' })), tot, tipo === 'Entrada' ? 'ok' : '') + '</div>' : '') +
    secF('Lançamentos') + lista(mov, rowM, 'Nada neste mês.'));
}
function detCat(cat, tipo) {
  tipo = tipo || 'Saída';
  const prev = somaMes(MES, -1);
  const mov = movMes().filter(m => m.tipo === tipo && (m.categoria || 'Outros') === cat).sort((a, b) => b.data.localeCompare(a.data));
  const ant = (REL?.mov || []).filter(m => mesDe(m.data) === prev && m.tipo === tipo && (m.categoria || 'Outros') === cat);
  const tot = soma(mov, m => m.valor), tA = soma(ant, m => m.valor), totT = soma(movMes().filter(m => m.tipo === tipo), m => m.valor);
  let meta = plural(mov.length, 'lançamento', 'lançamentos') + (totT ? ' · ' + Math.round(tot / totT * 100) + '% das ' + (tipo === 'Entrada' ? 'entradas' : 'saídas') : '');
  if (tA) { const d = tot - tA; meta += '<br>' + esc(nomeMesCurto(prev)) + ' inteiro: ' + brl(tA) + (MES === mesDe(hoje()) ? ' · até agora ' : ' · ') + (d > 0 ? '<b class="' + (tipo === 'Saída' ? 'neg' : 'pos') + '">' + brl(d) + ' a mais</b>' : '<b class="' + (tipo === 'Saída' ? 'pos' : 'neg') + '">' + brl(-d) + ' a menos</b>'); }
  let x = cab(cat, meta, tot, tipo === 'Entrada' ? 'pos' : '');
  if (tipo === 'Saída') {
    const lim = (REL?.rel?.limites || []).find(l => l.categoria === cat);
    const pct = lim ? Math.round(tot / (Number(lim.limite) || 1) * 100) : 0;
    const st = lim ? (pct >= 100 ? 'rd' : pct >= 80 ? 'am' : '') : '';
    x += secF('Limite do mês', lim ? pct + '%' : '') + '<div class="box pad">' +
      (lim ? '<div class="ltk" role="img" aria-label="' + pct + '% do limite"><i class="' + st + '" style="width:' + Math.min(100, pct) + '%"></i></div><p class="mu nota">' + (pct >= 100 ? 'Passou ' + brl(tot - lim.limite) + ' do limite.' : 'Ainda cabe ' + brl(lim.limite - tot) + ' até o limite.') + '</p>' : '<p class="mu nota" style="margin:0 0 4px">Sem limite para ' + esc(cat) + '. Escreva um valor para acompanhar.</p>') +
      '<div class="lmr"><label class="f"><span>Limite por mês</span><input id="cLim" inputmode="decimal" value="' + (lim ? valBR(lim.limite) : '') + '" placeholder="0,00"></label><button class="btn" id="cLimOk">Salvar</button></div></div>';
  }
  x += secF('Lançamentos de ' + nomeMesCurto(MES), brl(tot)) + lista(mov, rowM, 'Nada nesta categoria neste mês.');
  folha(x, s => {
    const b = s.querySelector('#cLimOk'); if (!b) return;
    b.onclick = async () => {
      const v = numBR(s.querySelector('#cLim').value);
      const novo = (REL.rel?.limites || []).filter(l => l.categoria !== cat).map(l => ({ categoria: l.categoria, limite: l.limite }));
      if (v !== null && v > 0) novo.push({ categoria: cat, limite: v });
      b.disabled = true; b.innerHTML = '<span class="spin"></span>';
      try { await api('rel_salvar', { chave: 'limites', valor: novo }); REL.rel = { ...(REL.rel || {}), limites: novo }; ls.set('rel_' + MES, REL); vib(8); toast(v ? 'Limite de ' + cat + ': ' + brl(v) + '.' : 'Tirei o limite de ' + cat + '.'); render(); refazFolha(); }
      catch (e) { b.disabled = false; b.textContent = 'Salvar'; toast(e.servidor ? e.message : 'Sem internet. Tente de novo.'); }
    };
  });
}
function detBanco(b) {
  const mov = movMes().filter(m => bancoDe(m.meio) === b).sort((x, y) => y.data.localeCompare(x.data));
  const e = soma(mov.filter(m => m.tipo === 'Entrada'), m => m.valor), s = soma(mov.filter(m => m.tipo === 'Saída'), m => m.valor);
  folha(cab(b, 'Movimentos de ' + nomeMesCurto(MES)) + eqConta([{ n: 'Entrou', v: '+ ' + brl(e), cls: 'pos' }, { n: 'Saiu', v: '− ' + brl(s) }], 'Saldo do mês', e - s) + secF('Lançamentos') + lista(mov, rowM, 'Nada neste banco.'));
}
function detDia(d) {
  const dia = MES + '-' + String(d).padStart(2, '0');
  const mov = movMes().filter(m => m.data === dia);
  const fa = faltaArtur().filter(l => l.vencimento === dia);
  const p = GF?.pts?.[d - 1];
  const val = p ? (p.real ?? p.proj) : null;
  let x = cab(diaSem(dia) + ', ' + ddmm(dia), val !== null ? (p.real !== null ? 'Resultado do mês até este dia' : 'Previsto até este dia, pagando o que falta') : '', val ?? undefined, val < 0 ? 'neg' : '');
  if (mov.length) x += secF('Movimentos do dia', plural(mov.length, 'lançamento', 'lançamentos')) + lista(mov, rowM);
  if (fa.length) x += secF('Contas que vencem neste dia', brl(soma(fa, l => l.valor))) + lista(fa, rowL);
  if (!mov.length && !fa.length) x += '<div class="box vazio">Nenhum movimento nem conta neste dia.</div>';
  folha(x);
}

// liga os toques de uma área (tela ou folha)
function ligarToques(r, emFolha) {
  const go = emFolha ? sub : abre;
  r.querySelectorAll('[data-det]').forEach(b => b.onclick = ev => { ev.stopPropagation(); vib(6); const k = b.dataset.det; if (DET[k]) go(() => DET[k]()); });
  r.querySelectorAll('[data-lanc]').forEach(b => b.onclick = () => { const id = b.dataset.lanc; go(() => abrirConta(id)); });
  r.querySelectorAll('[data-movd]').forEach(b => b.onclick = () => { const id = b.dataset.movd; const mv = (REL?.mov || []).find(x => x.id === id); if (mv) go(() => editarMov(mv)); });
  r.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { vib(6); const c = b.dataset.cat, t = b.dataset.ct || (emFolha ? 'Saída' : REL_CAT); go(() => detCat(c, t)); });
  r.querySelectorAll('[data-tipo]').forEach(b => b.onclick = () => { vib(6); const t = b.dataset.tipo; go(() => detTipo(t)); });
  r.querySelectorAll('[data-banco]').forEach(b => b.onclick = () => { vib(6); const k = b.dataset.banco; go(() => detBanco(k)); });
  r.querySelectorAll('[data-sald]').forEach(b => b.onclick = () => { vib(6); const k = b.dataset.sald; go(() => detSaldo(k)); });
  r.querySelectorAll('[data-pq]').forEach(b => b.onclick = () => { const q = b.dataset.pq; fecharFolha(true); FILTRO = 'todas'; ls.set('filtro', FILTRO); render(); setTimeout(() => rolarPara('p-' + slug(q)), 80); });
  r.querySelectorAll('[data-rola]').forEach(b => b.onclick = ev => { ev.stopPropagation(); vib(6); rolarPara(b.dataset.rola); });
  r.querySelectorAll('[data-tg]').forEach(b => b.onclick = () => {
    const k = b.dataset.tg, box = b.nextElementSibling, ab = FECH.has(k);
    ab ? FECH.delete(k) : FECH.add(k); ls.set('fech', [...FECH]);
    b.setAttribute('aria-expanded', String(ab)); box.classList.toggle('fechado', !ab); vib(5);
  });
}
const slug = s => String(s || '').normalize('NFD').replace(/[^\w]+/g, '-').toLowerCase();
function rolarPara(id) {
  const el = document.getElementById(id) || document.querySelector('[data-ali="' + id + '"]'); if (!el) return;
  if (el.dataset.tg && FECH.has(el.dataset.tg)) el.click();
  el.scrollIntoView({ behavior: reduz() ? 'auto' : 'smooth', block: 'start' });
  el.classList.remove('brilho'); void el.offsetWidth; el.classList.add('brilho');
}

// números que sobem contando na primeira vez
function contarNumeros(root) {
  if (reduz()) return;
  root.querySelectorAll('[data-n]').forEach(el => {
    const alvo = Number(el.dataset.n); if (!isFinite(alvo)) return;
    const fim = el.textContent, t0 = performance.now(), dur = 650;
    const passo = t => { const k = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - k, 3); el.textContent = brl(alvo * e); if (k < 1) requestAnimationFrame(passo); else el.textContent = fim; };
    requestAnimationFrame(passo);
  });
}

// anel de quanto já foi pago
function anel(pct, rot) {
  const r = 30, c = 2 * Math.PI * r, d = (c * Math.min(100, Math.max(0, pct)) / 100).toFixed(1);
  return '<svg class="anel" viewBox="0 0 76 76" role="img" aria-label="' + pct + '% pago"><circle class="af" cx="38" cy="38" r="' + r + '"/><circle class="ap" cx="38" cy="38" r="' + r + '" stroke-dasharray="' + d + ' ' + c.toFixed(1) + '" style="--c:' + c.toFixed(1) + '"/><text x="38" y="37" class="apn">' + pct + '%</text><text x="38" y="51" class="apr">' + esc(rot) + '</text></svg>';
}

// gráfico do Resumo: arrastar mostra o valor do dia, tocar abre o dia
let GF = null;
function ligarGrafico(m) {
  const svg = m.querySelector('.graf'); if (!svg || !GF) return;
  const sc = svg.querySelector('.scrub'), ln = sc.querySelector('line'), pt = sc.querySelector('circle'), tx = sc.querySelector('text'), bg = sc.querySelector('rect');
  const diaDe = ev => { const b = svg.getBoundingClientRect(), xs = (ev.clientX - b.left) * GF.W / b.width; return Math.max(1, Math.min(GF.ult, Math.round((xs - GF.ml) / (GF.W - GF.ml - GF.mr) * (GF.ult - 1) + 1))); };
  let ini = null, ult = 0;
  const mostra = d => {
    const p = GF.pts[d - 1], v = p.real ?? p.proj; if (v === null || v === undefined) { sc.style.display = 'none'; return; }
    const X = GF.x(d), Y = GF.y(v); sc.style.display = '';
    ln.setAttribute('x1', X); ln.setAttribute('x2', X);
    pt.setAttribute('cx', X); pt.setAttribute('cy', Y); pt.classList.toggle('pj', p.real === null);
    tx.textContent = String(d).padStart(2, '0') + '/' + MES.slice(5, 7) + ' · ' + brl(v);
    const w = tx.getComputedTextLength ? tx.getComputedTextLength() : 110, lx = Math.max(GF.ml, Math.min(GF.W - GF.mr - w - 12, X - w / 2 - 6));
    tx.setAttribute('x', lx + 6); bg.setAttribute('x', lx); bg.setAttribute('width', w + 12);
    if (d !== ult) { ult = d; vib(3); }
  };
  svg.addEventListener('pointerdown', ev => { ini = { x: ev.clientX, y: ev.clientY, t: Date.now() }; mostra(diaDe(ev)); });
  svg.addEventListener('pointermove', ev => { if (ev.pointerType === 'mouse' || ini) mostra(diaDe(ev)); });
  svg.addEventListener('pointerleave', () => { if (!ini) sc.style.display = 'none'; });
  svg.addEventListener('pointerup', ev => { if (ini && Math.abs(ev.clientX - ini.x) < 10 && Math.abs(ev.clientY - ini.y) < 10) { const d = diaDe(ev); abre(() => detDia(d)); } ini = null; });
  svg.addEventListener('pointercancel', () => { ini = null; sc.style.display = 'none'; });
}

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
