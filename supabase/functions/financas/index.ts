// Finanças da Casa – servidor (Supabase Edge Function "financas")
// Tabelas fin_* no mesmo projeto do BZD/Mercado. Login por código (o mesmo do app Mercado).
import { createClient } from "npm:@supabase/supabase-js@2";

const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
const out = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

// data de hoje em Brasília (UTC-3, sem horário de verão)
export function hoje() { return new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10); }
export function mesDe(d: string) { return String(d).slice(0, 7); }
export function somaMes(mes: string, n: number) {
  const [a, m] = mes.split("-").map(Number);
  const d = new Date(Date.UTC(a, m - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
export function ultimoDia(mes: string) {
  const [a, m] = mes.split("-").map(Number);
  return new Date(Date.UTC(a, m, 0)).getUTCDate();
}
// vencimento da conta fixa no mês (dia 31 em fevereiro vira o último dia)
export function vencNoMes(mes: string, dia: number | null, diaTxt?: string | null) {
  const ult = ultimoDia(mes);
  let d = dia || ult;
  if (/fim/i.test(diaTxt || "")) d = ult;
  return mes + "-" + String(Math.min(d, ult)).padStart(2, "0");
}
const num = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v;
  let t = String(v).replace(/[^\d,.-]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
const PRIMEIRO_MES = "2026-12"; // o app começou em dez/2026: meses antes disso não são gerados

const bump = async () => { const { data } = await db.rpc("fin_bump"); return data; };
async function ver() { const { data } = await db.from("fin_meta").select("ver").eq("chave", "ver").single(); return data?.ver || 0; }
async function config() {
  const { data } = await db.from("fin_meta").select("valor").eq("chave", "config").maybeSingle();
  try { return JSON.parse(data?.valor || "{}"); } catch (_e) { return {}; }
}
const veSaldo = (eu: any, cfg: any) => eu.papel === "admin" || !!cfg.thassia_ve_saldo || !!eu.perm?.saldo;
const log = (por: string, acao: string, detalhe: unknown) => db.from("fin_log").insert({ por, acao, detalhe });

// cria os lançamentos das contas fixas de um mês (uma vez por conta e mês)
async function gerarMes(mes: string) {
  if (mes < PRIMEIRO_MES || mes > somaMes(mesDe(hoje()), 2)) return;
  const { data: contas } = await db.from("fin_contas").select("*").eq("ativo", true);
  const { data: ja } = await db.from("fin_lanc").select("conta_id").eq("mes", mes).not("conta_id", "is", null);
  const tem = new Set((ja || []).map((x: any) => x.conta_id));
  const novos = (contas || []).filter((c: any) => !tem.has(c.id)).map((c: any) => ({
    conta_id: c.id, mes, nome: c.nome, vencimento: vencNoMes(mes, c.dia, c.dia_txt), valor: c.valor, quem: c.quem, forma: c.forma,
    obs: c.variavel ? "Valor a confirmar" : null, origem: "fixa",
  }));
  if (novos.length) { await db.from("fin_lanc").upsert(novos, { onConflict: "conta_id,mes", ignoreDuplicates: true }); await bump(); }
}

async function estado(eu: any, mes: string) {
  await gerarMes(mes);
  const cfg = await config();
  const [v, l, atr, c, s, p] = await Promise.all([
    ver(),
    db.from("fin_lanc").select("*").eq("mes", mes).eq("apagado", false).order("vencimento"),
    // contas de meses anteriores ainda abertas ou a conferir aparecem junto
    db.from("fin_lanc").select("*").lt("mes", mes).in("status", ["aberto", "conferir"]).eq("apagado", false).order("vencimento"),
    db.from("fin_contas").select("*").eq("ativo", true).order("ordem"),
    veSaldo(eu, cfg) ? db.from("fin_saldos").select("*").order("ordem") : Promise.resolve({ data: null }),
    eu.papel === "admin" ? db.from("fin_pessoas").select("id,nome,papel,quem,perm").order("ordem") : Promise.resolve({ data: null }),
  ]);
  // pagamentos depois da data de cada saldo, para o saldo estimado de hoje
  let pagosDepois: any[] = [];
  if (s.data) {
    const datas = (s.data as any[]).map((x) => x.data).filter(Boolean).sort();
    if (datas.length) {
      const { data } = await db.from("fin_lanc").select("id,nome,valor_pago,pago_em,pago_de").eq("status", "pago").eq("apagado", false).gt("pago_em", datas[0]);
      pagosDepois = data || [];
    }
  }
  return { ver: v, eu, mes, hoje: hoje(), lanc: [...(atr.data || []), ...(l.data || [])], contas: c.data, saldos: s.data, pagos_depois: pagosDepois, pessoas: p.data, config: cfg };
}

// relatórios (só o Artur): movimentos do mês e do anterior + dados fixos do antigo painel
const REL_CHAVES = ["limites", "metas", "tcross", "inss", "mei", "mov_cobertura"];
async function relatorio(mes: string) {
  const ini = somaMes(mes, -1) + "-01", fim = mes + "-" + String(ultimoDia(mes)).padStart(2, "0");
  const [m, r] = await Promise.all([
    db.from("fin_mov").select("id,data,tipo,descricao,categoria,valor,meio,origem").eq("apagado", false).gte("data", ini).lte("data", fim).order("data", { ascending: false }),
    db.from("fin_meta").select("chave,valor").in("chave", REL_CHAVES.map((k) => "rel_" + k)),
  ]);
  const rel: any = {};
  for (const x of r.data || []) { try { rel[x.chave.slice(4)] = JSON.parse(x.valor); } catch (_e) { /* ignora */ } }
  const { data: ult } = await db.from("fin_mov").select("data").eq("apagado", false).order("data", { ascending: false }).limit(1);
  return { mes, mov: m.data || [], rel, ultimo_mov: ult?.[0]?.data || null };
}
async function guardarMovs(movs: any[]) {
  let n = 0;
  for (const x of movs || []) {
    const valor = num(x.valor);
    if (!x.data || !["Entrada", "Saída"].includes(x.tipo) || valor === null) continue;
    const { data: ja } = await db.from("fin_mov").select("id").eq("data", x.data).eq("tipo", x.tipo).eq("valor", valor).eq("descricao", x.descricao || "").eq("apagado", false).limit(1);
    if (ja?.length) continue;
    await db.from("fin_mov").insert({ data: x.data, tipo: x.tipo, descricao: x.descricao || "", categoria: x.categoria || "Outros", valor, meio: x.meio || null, origem: "tarefa" });
    n++;
  }
  return n;
}

function podeMexer(eu: any, quem: string) { return eu.papel === "admin" || quem === eu.quem; }

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let b: any = {};
  try { b = req.method === "GET" ? Object.fromEntries(new URL(req.url).searchParams) : await req.json(); }
  catch (_e) { return out({ erro: "Pedido inválido" }, 400); }
  const acao = String(b.acao || "");
  const agora = new Date().toISOString();
  try {
    // ---- tarefas agendadas de finanças (token fixo guardado no banco) ----
    if (acao.startsWith("tarefa_")) {
      const { data: t } = await db.from("fin_meta").select("valor").eq("chave", "tarefa_token").single();
      if (!b.token || b.token !== t?.valor) return out({ erro: "token inválido" }, 401);
      const mes = String(b.mes || mesDe(hoje()));
      if (acao === "tarefa_ler") { await gerarMes(mes); return out(await estado({ papel: "admin", nome: "Tarefa", quem: "Artur" }, mes)); }
      if (acao === "tarefa_aplicar") {
        // b.pagos: [{id, valor_pago, pago_em, pago_de}] · b.saldos: [{conta, saldo, data, fonte}] · b.novos: [{nome, vencimento, valor, quem}]
        let n = 0;
        for (const p of b.pagos || []) {
          const { data: atual } = await db.from("fin_lanc").select("id,status,valor").eq("id", p.id).maybeSingle();
          if (!atual || atual.status === "pago") continue;
          await db.from("fin_lanc").update({ status: "pago", pago_em: p.pago_em || hoje(), valor_pago: num(p.valor_pago) ?? atual.valor, pago_de: p.pago_de || null, pago_por: "Tarefa", atualizado_em: agora }).eq("id", p.id);
          n++;
        }
        for (const s of b.saldos || []) {
          if (!s.conta) continue;
          await db.from("fin_saldos").upsert({ conta: s.conta, saldo: num(s.saldo), data: s.data || hoje(), fonte: s.fonte || "tarefa", atualizado_por: "Tarefa", atualizado_em: agora });
          n++;
        }
        for (const x of b.novos || []) {
          if (!x.nome || !x.vencimento) continue;
          await db.from("fin_lanc").insert({ mes: mesDe(x.vencimento), nome: x.nome, vencimento: x.vencimento, valor: num(x.valor), quem: x.quem || "Artur", origem: "tarefa", obs: x.obs || null });
          n++;
        }
        n += await guardarMovs(b.movs || []);
        for (const k of Object.keys(b.rel || {})) {
          if (!REL_CHAVES.includes(k)) continue;
          await db.from("fin_meta").upsert({ chave: "rel_" + k, valor: JSON.stringify(b.rel[k]) });
          n++;
        }
        await log("Tarefa", acao, { n });
        return out({ ok: true, alteracoes: n, ver: await bump() });
      }
      return out({ erro: "Ação desconhecida" }, 400);
    }

    if (acao === "login") {
      const ip = req.headers.get("x-forwarded-for")?.split(",")[0] || "?";
      const desde = new Date(Date.now() - 15 * 60e3).toISOString();
      const { count } = await db.from("fin_login_falhas").select("id", { count: "exact", head: true }).eq("ip", ip).gte("em", desde);
      if ((count || 0) >= 10) return out({ erro: "Muitas tentativas. Espere 15 minutos e tente de novo." }, 429);
      const { data: p } = await db.from("fin_pessoas").select("id,nome,papel,quem,perm").eq("codigo", String(b.codigo || "").trim()).maybeSingle();
      if (!p) { await db.from("fin_login_falhas").insert({ ip }); return out({ erro: "Código não encontrado. Use o mesmo código do app Mercado." }, 401); }
      return out({ eu: p });
    }

    const { data: eu } = await db.from("fin_pessoas").select("id,nome,papel,quem,perm").eq("codigo", String(b.codigo || "")).maybeSingle();
    if (!eu) return out({ erro: "Código inválido", sair: true }, 401);
    const admin = eu.papel === "admin";

    if (acao === "ver") return out({ ver: await ver() });
    if (acao === "estado") return out(await estado(eu, String(b.mes || mesDe(hoje())).slice(0, 7)));

    if (acao === "pagar" || acao === "desfazer") {
      const { data: l } = await db.from("fin_lanc").select("*").eq("id", b.id).maybeSingle();
      if (!l) return out({ erro: "Conta não encontrada" }, 404);
      if (!podeMexer(eu, l.quem)) return out({ erro: "Essa conta é de outra pessoa." }, 403);
      const upd = acao === "pagar"
        ? { status: "pago", pago_em: b.pago_em || hoje(), valor_pago: num(b.valor_pago) ?? l.valor, pago_de: b.pago_de || null, pago_por: eu.nome, obs: b.obs ?? l.obs, atualizado_em: agora }
        : { status: l.mes < mesDe(hoje()) && l.origem === "painel" ? "conferir" : "aberto", pago_em: null, valor_pago: null, pago_de: null, pago_por: null, atualizado_em: agora };
      await db.from("fin_lanc").update(upd).eq("id", l.id);
      await log(eu.nome, acao, { id: l.id, nome: l.nome, ...upd });
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "lanc_salvar") {
      const d = b.d || {};
      const campos: any = {};
      for (const k of ["nome", "vencimento", "obs", "quem", "forma"]) if (k in d) campos[k] = d[k] === "" ? null : d[k];
      if ("valor" in d) campos.valor = num(d.valor);
      if (campos.vencimento) campos.mes = mesDe(campos.vencimento);
      if (!admin) campos.quem = eu.quem;
      if (d.id) {
        const { data: l } = await db.from("fin_lanc").select("quem").eq("id", d.id).maybeSingle();
        if (!l) return out({ erro: "Conta não encontrada" }, 404);
        if (!podeMexer(eu, l.quem)) return out({ erro: "Essa conta é de outra pessoa." }, 403);
        await db.from("fin_lanc").update({ ...campos, atualizado_em: agora }).eq("id", d.id);
      } else {
        if (!campos.nome || !campos.vencimento) return out({ erro: "Preencha o nome e o vencimento." }, 400);
        await db.from("fin_lanc").insert({ ...campos, quem: campos.quem || eu.quem, origem: "app" });
      }
      await log(eu.nome, acao, d);
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "lanc_apagar") {
      const { data: l } = await db.from("fin_lanc").select("quem,nome").eq("id", b.id).maybeSingle();
      if (!l) return out({ erro: "Conta não encontrada" }, 404);
      if (!podeMexer(eu, l.quem)) return out({ erro: "Essa conta é de outra pessoa." }, 403);
      await db.from("fin_lanc").update({ apagado: !b.voltar, atualizado_em: agora }).eq("id", b.id);
      await log(eu.nome, acao, { id: b.id, nome: l.nome, voltar: !!b.voltar });
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "conta_salvar") {
      const d = b.d || {};
      if (!admin && d.quem && d.quem !== eu.quem) return out({ erro: "Só o Artur muda contas de outra pessoa." }, 403);
      const campos: any = {};
      for (const k of ["nome", "dia_txt", "quem", "forma", "categoria", "pix_chave", "pix_tipo", "pix_banco", "pix_nome", "como_pagar"]) if (k in d) campos[k] = d[k] === "" ? null : d[k];
      if ("dia" in d) campos.dia = d.dia === "" || d.dia === null ? null : Math.max(1, Math.min(31, parseInt(d.dia)));
      if ("valor" in d) campos.valor = num(d.valor);
      if ("variavel" in d) campos.variavel = !!d.variavel;
      let id = d.id;
      if (id) {
        const { data: c } = await db.from("fin_contas").select("quem").eq("id", id).maybeSingle();
        if (!c) return out({ erro: "Conta não encontrada" }, 404);
        if (!podeMexer(eu, c.quem)) return out({ erro: "Essa conta é de outra pessoa." }, 403);
        await db.from("fin_contas").update({ ...campos, atualizado_em: agora }).eq("id", id);
      } else {
        if (!campos.nome) return out({ erro: "Dê um nome para a conta." }, 400);
        const { data: mx } = await db.from("fin_contas").select("ordem").order("ordem", { ascending: false }).limit(1);
        const { data: nova } = await db.from("fin_contas").insert({ ...campos, quem: campos.quem || eu.quem, ordem: (mx?.[0]?.ordem || 0) + 1 }).select("id").single();
        id = nova?.id;
      }
      // leva a mudança para os lançamentos em aberto deste mês e dos próximos
      const { data: c } = await db.from("fin_contas").select("*").eq("id", id).single();
      const mesAtual = mesDe(hoje());
      const { data: abertos } = await db.from("fin_lanc").select("id,mes").eq("conta_id", id).eq("status", "aberto").gte("mes", mesAtual);
      for (const l of abertos || []) {
        await db.from("fin_lanc").update({ nome: c.nome, valor: c.valor, quem: c.quem, forma: c.forma, vencimento: vencNoMes(l.mes, c.dia, c.dia_txt), atualizado_em: agora }).eq("id", l.id);
      }
      if (!d.id) await gerarMes(mesAtual);
      await log(eu.nome, acao, { id, ...campos });
      return out({ ok: true, id, ver: await bump() });
    }

    if (acao === "conta_apagar") {
      const { data: c } = await db.from("fin_contas").select("quem,nome").eq("id", b.id).maybeSingle();
      if (!c) return out({ erro: "Conta não encontrada" }, 404);
      if (!podeMexer(eu, c.quem)) return out({ erro: "Essa conta é de outra pessoa." }, 403);
      await db.from("fin_contas").update({ ativo: false, atualizado_em: agora }).eq("id", b.id);
      // some dos próximos meses; o mês atual continua como está
      await db.from("fin_lanc").update({ apagado: true, atualizado_em: agora }).eq("conta_id", b.id).eq("status", "aberto").gt("mes", mesDe(hoje()));
      await log(eu.nome, acao, { id: b.id, nome: c.nome });
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "saldo_salvar") {
      const cfg = await config();
      if (!admin && !veSaldo(eu, cfg)) return out({ erro: "Sem acesso ao saldo." }, 403);
      if (!admin) return out({ erro: "Só o Artur atualiza o saldo." }, 403);
      if (!b.conta) return out({ erro: "Escolha a conta." }, 400);
      const { data: atual } = await db.from("fin_saldos").select("conta,ordem,pagavel").eq("conta", b.conta).maybeSingle();
      await db.from("fin_saldos").upsert({ conta: b.conta, saldo: num(b.saldo), data: b.data || hoje(), fonte: "informado no app por " + eu.nome, ordem: atual?.ordem ?? 9, pagavel: atual?.pagavel ?? true, atualizado_por: eu.nome, atualizado_em: agora });
      await log(eu.nome, acao, { conta: b.conta, saldo: b.saldo });
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "config_salvar" && admin) {
      const cfg = { ...(await config()), ...(b.config || {}) };
      await db.from("fin_meta").upsert({ chave: "config", valor: JSON.stringify(cfg) });
      await log(eu.nome, acao, cfg);
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "relatorio") {
      if (!admin) return out({ erro: "Os relatórios são só do Artur." }, 403);
      return out(await relatorio(String(b.mes || mesDe(hoje())).slice(0, 7)));
    }

    if (acao === "mov_salvar" && admin) {
      const d = b.d || {};
      const valor = num(d.valor);
      const campos: any = {};
      for (const k of ["data", "tipo", "descricao", "categoria", "meio"]) if (k in d) campos[k] = d[k] === "" ? null : d[k];
      if ("valor" in d) campos.valor = valor;
      if (campos.tipo && !["Entrada", "Saída"].includes(campos.tipo)) return out({ erro: "Tipo inválido" }, 400);
      if (d.id) await db.from("fin_mov").update(campos).eq("id", d.id);
      else {
        if (!campos.data || !campos.tipo || valor === null) return out({ erro: "Preencha data, tipo e valor." }, 400);
        await db.from("fin_mov").insert({ ...campos, categoria: campos.categoria || "Outros", origem: "app" });
      }
      await log(eu.nome, acao, { nome: campos.descricao, ...campos });
      return out({ ok: true, ver: await bump() });
    }
    if (acao === "mov_apagar" && admin) {
      await db.from("fin_mov").update({ apagado: !b.voltar }).eq("id", b.id);
      await log(eu.nome, acao, { id: b.id, voltar: !!b.voltar });
      return out({ ok: true, ver: await bump() });
    }
    if (acao === "rel_salvar" && admin) {
      if (!["limites", "metas"].includes(b.chave) || !Array.isArray(b.valor)) return out({ erro: "Não dá para mudar isso pelo app." }, 400);
      await db.from("fin_meta").upsert({ chave: "rel_" + b.chave, valor: JSON.stringify(b.valor) });
      await log(eu.nome, acao, { nome: b.chave === "limites" ? "Limites do mês" : "Metas" });
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "historico") {
      const { data } = await db.from("fin_log").select("em,por,acao,detalhe").order("em", { ascending: false }).limit(60);
      return out({ log: admin ? data : (data || []).filter((x: any) => x.por === eu.nome) });
    }

    return out({ erro: "Ação desconhecida ou sem permissão: " + acao }, 400);
  } catch (e) {
    return out({ erro: "Erro no servidor: " + ((e as Error).message || e) }, 500);
  }
});
