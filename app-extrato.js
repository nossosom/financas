// Finanças da Casa · Pix à vista e envio de extrato (parte do app; as partes dividem as mesmas variáveis globais)
'use strict';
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

