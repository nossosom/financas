// Finanças da Casa · aba Resumo: informes, comparativos e sobra do mês (parte do app; as partes dividem as mesmas variáveis globais)
'use strict';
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

