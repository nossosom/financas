// Finanças da Casa · app do Artur e da Thassia
'use strict';
const API = 'https://axbpgfktzmjtlntdhape.supabase.co/functions/v1/financas';
const VERSAO = 1;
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
  $('#fab').classList.toggle('hide', VIEW !== 'pagar');
    $('.top').style.display = (VIEW === 'pagar') ? '' : 'none';
  const off = $('#off');
  if (OPS.length) { off.textContent = 'Sem internet: ' + plural(OPS.length, 'mudança vai', 'mudanças vão') + ' para o servidor quando a conexão voltar.'; off.classList.remove('hide'); }
  else off.classList.add('hide');
  const m = $('#main');
  if (!S) { m.innerHTML = esqueleto(); return; }
  m.innerHTML = VIEW === 'pagar' ? telaPagar() : VIEW === 'saldo' ? telaSaldo() : VIEW === 'fixas' ? telaFixas() : telaMais();
  ligar();
  if (!ABRIU) { m.classList.add('intro'); [...m.children].forEach((c, i) => c.style.setProperty('--i', i)); ABRIU = true; setTimeout(() => m.classList.remove('intro'), 900); }
}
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
  if (FILTRO === 'todas' && !minha(l)) subs.push('<span class="tag">' + esc(l.quem) + '</span>');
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
    (pix ? '<div class="pixw"><button class="pix" data-pix="' + l.id + '" aria-label="Copiar a chave Pix de ' + esc(l.nome) + '"><svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg><span>Pix ' + esc((pix.tipo ? pix.tipo + ' ' : '') + pix.chave) + '</span></button></div>' : '') +
  '</div>';
}
function grupo(tit, itens, cls = '', total = true) {
  if (!itens.length) return '';
  const soma = itens.reduce((a, l) => a + Number((l.status === 'pago' ? (l.valor_pago ?? l.valor) : l.valor) || 0), 0);
  return '<div class="sec ' + cls + '"><span>' + esc(tit) + '</span><span class="ct">' + (total ? brl(soma) : plural(itens.length, 'conta', 'contas')) + '</span></div>' +
    '<div class="box">' + itens.map(linha).join('') + '</div>';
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
  const pago = pagas.reduce((a, l) => a + Number(l.valor_pago ?? l.valor ?? 0), 0);
  const tot = falta + pago;
  const pct = tot ? Math.round(pago / tot * 100) : 0;
  const atual = MES === mesDe(h);
  const futuro = MES > mesDe(h);
  let hero = '<section class="hero" aria-label="Resumo de ' + esc(nomeMes(MES)) + '">' +
    '<div class="rot">' + (futuro ? 'Previsto para ' + esc(nomeMes(MES)) : abertos.length ? 'Falta pagar' + (FILTRO === 'minhas' && S.eu ? '' : '') : 'Tudo pago') + '</div>' +
    '<div class="big">' + (abertos.length ? brl(falta) : '✓ ' + brl(pago)) + '</div>' +
    '<div class="lin">' + (abertos.length ? plural(abertos.length, 'conta', 'contas') + (atr.length ? ' · <b class="neg">' + plural(atr.length, 'atrasada', 'atrasadas') + '</b>' : '') + (semValor ? ' · ' + plural(semValor, 'sem valor', 'sem valor') : '') : 'Nenhuma conta em aberto neste mês.') + '</div>' +
    (tot && !futuro ? '<div class="bar" role="img" aria-label="' + pct + '% pago"><i style="width:' + pct + '%"></i></div><div class="lin"><b>' + brl(pago) + '</b> pagos de ' + brl(tot) + '</div>' : '');
  // quanto sobra depois das contas (só o que sai das contas do Artur neste mês; cartão fica para a fatura)
  if (S.saldos && atual) {
    const disp = S.saldos.filter(s => s.pagavel && s.saldo !== null).reduce((a, s) => a + (saldoEstimado(s) || 0), 0);
    const saiConta = (S.lanc || []).filter(l => !l.apagado && l.status === 'aberto' && l.quem === 'Artur' && !ehCartao(l) && (l.mes === MES || l.vencimento < h)).reduce((a, l) => a + Number(l.valor || 0), 0);
    const sobra = disp - saiConta;
    hero += '<button class="sobra" data-ir="saldo" style="width:100%;text-align:left"><span>Depois de pagar as contas do Artur, sobra</span><b class="' + (sobra < 0 ? 'neg' : '') + '">' + brl(sobra) + '</b></button>';
  }
  hero += '</section>';
  const seg = '<div class="seg" role="tablist"><button role="tab" data-f="minhas" class="' + (FILTRO === 'minhas' ? 'on' : '') + '" aria-selected="' + (FILTRO === 'minhas') + '">Minhas</button><button role="tab" data-f="todas" class="' + (FILTRO === 'todas' ? 'on' : '') + '" aria-selected="' + (FILTRO === 'todas') + '">Da casa toda</button></div>';
  let corpo = '';
  if (futuro) corpo += grupo('Contas de ' + nomeMes(MES), abertos);
  else {
    corpo += grupo('Atrasadas', atr, 'rd');
    corpo += grupo('Vencem hoje', hj, 'am');
    corpo += grupo('Próximos 7 dias', sem);
    corpo += grupo(atual ? 'Até o fim do mês' : 'Em aberto', dep);
  }
  if (conf.length) corpo += '<div class="sec am"><span>Conferir se foi paga</span><span class="ct">' + brl(conf.reduce((a, l) => a + Number(l.valor || 0), 0)) + '</span></div><div class="box">' + conf.map(linha).join('') + '</div>';
  if (pagas.length) corpo += '<details class="pagas"' + (abertos.length ? '' : ' open') + '><summary><div class="sec"><svg class="chev" viewBox="0 0 24 24" style="width:16px;height:16px"><path d="M9 6l6 6-6 6"/></svg><span>Pagas</span><span class="ct">' + plural(pagas.length, 'conta', 'contas') + ' · ' + brl(pago) + '</span></div></summary><div class="box">' + pagas.map(linha).join('') + '</div></details>';
  if (!abertos.length && !conf.length && !pagas.length) corpo = '<div class="box vazio"><b>Nenhuma conta ' + (FILTRO === 'minhas' ? 'sua ' : '') + 'em ' + esc(nomeMes(MES)) + '</b>Toque em <b style="display:inline">+ Conta</b> para lançar uma conta só deste mês, ou cadastre uma conta que se repete em Contas fixas.</div>';
  return hero + seg + corpo;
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
    return '<button class="sl" data-saldo="' + esc(s.conta) + '"' + (admin() ? '' : ' disabled') + '>' + ic + '<span class="tx"><span class="nm">' + esc(s.conta) + '</span><span class="sub mu">' + esc(sub) + '</span></span><span class="v ' + (est !== null && est < 0 ? 'neg' : '') + '">' + (est === null ? (admin() ? 'Informar' : '—') : brl(est)) + '</span></button>';
  };
  return '<section class="hero"><div class="rot">Nas contas para pagar o dia a dia</div><div class="big ' + (disp < 0 ? 'neg' : '') + '">' + brl(disp) + '</div>' +
    '<div class="lin">Contas do Artur em aberto até o fim do mês, fora o cartão: <b>' + brl(saiConta) + '</b></div>' +
    '<div class="sobra"><span>Depois de pagar, sobra</span><b class="' + (sobra < 0 ? 'neg' : '') + '">' + brl(sobra) + '</b></div></section>' +
    '<div class="sec"><span>Contas correntes</span></div><div class="box">' + pag.map(linhaS).join('') + '</div>' +
    (res.length ? '<div class="sec"><span>Reserva</span><span class="ct">' + brl(res.reduce((a, s) => a + (saldoEstimado(s) || 0), 0)) + '</span></div><div class="box">' + res.map(linhaS).join('') + '</div>' : '') +
    '<p class="mu" style="font-size:.84rem;margin:14px 8px">O saldo parte do último extrato e desconta o que foi marcado como pago depois dele.' + (admin() ? ' Toque numa conta para atualizar o saldo.' : '') + '</p>';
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
    if (FILTRO === 'todas' && c.quem !== eu()?.quem) sub.push('<span class="tag">' + esc(c.quem) + '</span>');
    return '<button class="it fx" data-conta="' + c.id + '" style="width:100%;text-align:left"><span class="dt" aria-hidden="true"><b>' + (c.dia_txt && /fim/i.test(c.dia_txt) ? 'fim' : (c.dia || '—')) + '</b></span><span class="tx"><span class="nm">' + esc(c.nome) + '</span><span class="sub">' + sub.join('') + '</span></span><span class="dir"><span class="v">' + (c.valor === null ? 'varia' : brl(c.valor)) + '</span>' + (c.variavel && c.valor !== null ? '<span class="mu" style="font-size:.74rem">média</span>' : '') + '</span></button>';
  };
  return '<div class="sec" style="margin-top:12px"><span>Contas que se repetem todo mês</span><span class="ct">' + brl(tot) + '</span></div>' + seg +
    (cs.length ? '<div class="box">' + cs.map(lin).join('') + '</div>' : '<div class="box vazio"><b>Nenhuma conta fixa</b>Cadastre as contas que vencem todo mês, e elas aparecem sozinhas em Pagar.</div>') +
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
  m.querySelectorAll('[data-abre]').forEach(b => b.onclick = () => abrirConta(b.dataset.abre));
  m.querySelectorAll('[data-paga]').forEach(b => b.onclick = ev => { ev.stopPropagation(); pagarRapido(b.dataset.paga, b); });
  m.querySelectorAll('[data-pix]').forEach(b => b.onclick = ev => { ev.stopPropagation(); copiarPixDe(b.dataset.pix, b); });
  m.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { FILTRO = b.dataset.f; ls.set('filtro', FILTRO); trocar(render); });
  m.querySelectorAll('[data-ir]').forEach(b => b.onclick = () => ir(b.dataset.ir));
  m.querySelectorAll('[data-saldo]').forEach(b => b.onclick = () => admin() && editarSaldo(b.dataset.saldo));
  m.querySelectorAll('[data-conta]').forEach(b => b.onclick = () => editarFixa(b.dataset.conta));
  const nf = $('#novaFixa'); if (nf) nf.onclick = () => editarFixa(null);
  const tg = $('#tgSaldo'); if (tg) tg.onclick = async () => { const v = !S.config?.thassia_ve_saldo; S.config = { ...(S.config || {}), thassia_ve_saldo: v }; render(); try { await api('config_salvar', { config: { thassia_ve_saldo: v } }); toast(v ? 'A Thassia agora vê o saldo.' : 'O saldo ficou só para você.'); } catch (e) { toast('Não consegui salvar: ' + e.message); carregar(); } };
  const ins = $('#instalar'); if (ins) ins.onclick = () => { if (window._bip) { window._bip.prompt(); window._bip = null; } else toast('Use o menu do navegador para adicionar à tela inicial.'); };
  const at = $('#atualizar'); if (at) at.onclick = () => { toast('Buscando…'); carregar(true); };
  const sa = $('#sair'); if (sa) sa.onclick = () => { if (confirm('Sair deste celular? Para entrar de novo você vai precisar do código.')) sair(true); };
  if ($('#hist')) historico();
}
function ir(v) { if (v === VIEW) return; history.pushState({ v }, ''); trocar(() => { VIEW = v; render(); scrollTo(0, 0); }); }
function trocar(fn) {
  if (document.startViewTransition && !reduz()) { try { window._vt?.skipTransition(); } catch (e) {} window._vt = document.startViewTransition(fn); }
  else fn();
}
addEventListener('popstate', () => { if (fecharFolha()) return; if (VIEW !== 'pagar') trocar(() => { VIEW = 'pagar'; render(); }); });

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
  toast(ok ? 'Chave Pix copiada' + (p.nome ? ' · ' + p.nome.split(' ')[0] : '') + '. Cole no app do banco.' : 'Não consegui copiar. Chave: ' + p.chave);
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
  s.innerHTML = '<div class="grab" aria-hidden="true"></div>' + html;
  s.classList.add('on'); $('#sheetBg').classList.add('on');
  if (!FOLHA) history.pushState({ f: 1 }, '');
  FOLHA = s; s.scrollTop = 0;
  aoAbrir && aoAbrir(s);
  setTimeout(() => { const f = s.querySelector('[autofocus]'); if (f) f.focus(); else s.querySelector('h2')?.setAttribute('tabindex', '-1'), s.querySelector('h2')?.focus({ preventScroll: true }); }, 60);
  return s;
}
function fecharFolha(volta) {
  if (!FOLHA) return false;
  $('#sheet').classList.remove('on'); $('#sheetBg').classList.remove('on'); FOLHA = null;
  if (volta) history.back();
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

const ACAO_TX = { pagar: 'marcou como paga', desfazer: 'desfez o pagamento de', lanc_salvar: 'salvou', lanc_apagar: 'tirou do mês', conta_salvar: 'mudou a conta fixa', conta_apagar: 'parou de cobrar', saldo_salvar: 'atualizou o saldo de', config_salvar: 'mudou quem vê o saldo', tarefa_aplicar: 'atualizou pelo extrato' };
async function historico() {
  try {
    const r = await api('historico');
    const el = $('#hist'); if (!el) return;
    el.innerHTML = (r.log || []).slice(0, 25).map(x => {
      const d = x.detalhe || {};
      const nm = d.nome || d.conta || '';
      const dt = new Date(x.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return '<div class="log"><b>' + esc(x.por) + '</b> ' + esc(ACAO_TX[x.acao] || x.acao) + (nm ? ' <b>' + esc(nm) + '</b>' : '') + '<div class="mu">' + esc(dt) + '</div></div>';
    }).join('') || '<div class="log mu">Nada mudou ainda pelo app.</div>';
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

if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
(function inicio() {
  const q = new URLSearchParams(location.search);
  const v = q.get('v'); if (v && ['pagar', 'saldo', 'fixas', 'mais'].includes(v)) VIEW = v;
  if (q.has('c') || q.has('v')) history.replaceState(null, '', location.pathname);
  if (q.get('c')) return entrar(q.get('c'));
  ls.set('ult_mes', MES);
  if (COD) { S = ls.get('s_' + MES, null); render(); carregar(); }
  else render();
})();
