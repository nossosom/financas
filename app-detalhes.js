// Finanças da Casa · tudo tocável: detalhes da tela Pagar, parcelas, agência e conta, gráficos (parte do app; as partes dividem as mesmas variáveis globais)
'use strict';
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

