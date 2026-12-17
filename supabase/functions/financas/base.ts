// Finanças da Casa – servidor: banco, datas, estado do mês e relatórios (usado por index.ts, extrato.ts e avisos.ts)
import { createClient } from "npm:@supabase/supabase-js@2";

export const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { db: { schema: "financas" } });
export const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};
export const out = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });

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
export const num = (v: unknown) => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v;
  let t = String(v).replace(/[^\d,.-]/g, "");
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
};
export const PRIMEIRO_MES = "2026-12"; // o app começou em dez/2026: meses antes disso não são gerados

export const bump = async () => { const { data } = await db.rpc("bump"); return data; };
export async function ver() { const { data } = await db.from("meta").select("ver").eq("chave", "ver").single(); return data?.ver || 0; }
export async function config() {
  const { data } = await db.from("meta").select("valor").eq("chave", "config").maybeSingle();
  try { return JSON.parse(data?.valor || "{}"); } catch (_e) { return {}; }
}
export const veSaldo = (eu: any, cfg: any) => eu.papel === "admin" || !!cfg.thassia_ve_saldo || !!eu.perm?.saldo;
export const log = (por: string, acao: string, detalhe: unknown) => db.from("log").insert({ por, acao, detalhe });

// cria os lançamentos das contas fixas de um mês (uma vez por conta e mês)
export async function gerarMes(mes: string) {
  if (mes < PRIMEIRO_MES || mes > somaMes(mesDe(hoje()), 2)) return;
  const { data: contas } = await db.from("contas").select("*").eq("ativo", true);
  const { data: ja } = await db.from("lanc").select("conta_id").eq("mes", mes).not("conta_id", "is", null);
  const tem = new Set((ja || []).map((x: any) => x.conta_id));
  const novos = (contas || []).filter((c: any) => !tem.has(c.id)).map((c: any) => ({
    conta_id: c.id, mes, nome: c.nome, vencimento: vencNoMes(mes, c.dia, c.dia_txt), valor: c.valor, quem: c.quem, forma: c.forma,
    obs: c.variavel ? "Valor a confirmar" : null, origem: "fixa",
  }));
  if (novos.length) { await db.from("lanc").upsert(novos, { onConflict: "conta_id,mes", ignoreDuplicates: true }); await bump(); }
}

export async function estado(eu: any, mes: string) {
  await gerarMes(mes);
  const cfg = await config();
  const [v, l, atr, c, s, p] = await Promise.all([
    ver(),
    db.from("lanc").select("*").eq("mes", mes).eq("apagado", false).order("vencimento"),
    // contas de meses anteriores ainda abertas ou a conferir aparecem junto
    db.from("lanc").select("*").lt("mes", mes).in("status", ["aberto", "conferir"]).eq("apagado", false).order("vencimento"),
    db.from("contas").select("*").eq("ativo", true).order("ordem"),
    veSaldo(eu, cfg) ? db.from("saldos").select("*").order("ordem") : Promise.resolve({ data: null }),
    eu.papel === "admin" ? db.from("pessoas").select("id,nome,papel,quem,perm").order("ordem") : Promise.resolve({ data: null }),
  ]);
  // pagamentos depois da data de cada saldo, para o saldo estimado de hoje
  let pagosDepois: any[] = [];
  if (s.data) {
    const datas = (s.data as any[]).map((x) => x.data).filter(Boolean).sort();
    if (datas.length) {
      const { data } = await db.from("lanc").select("id,nome,valor_pago,pago_em,pago_de").eq("status", "pago").eq("apagado", false).gt("pago_em", datas[0]);
      pagosDepois = data || [];
    }
  }
  return { ver: v, eu, mes, hoje: hoje(), lanc: [...(atr.data || []), ...(l.data || [])], contas: c.data, saldos: s.data, pagos_depois: pagosDepois, pessoas: p.data, config: cfg };
}

// relatórios (só o Artur): movimentos do mês e do anterior + dados fixos do antigo painel
export const REL_CHAVES = ["limites", "metas", "tcross", "inss", "mei", "mov_cobertura", "parcelas"];
export async function relatorio(mes: string) {
  const ini = somaMes(mes, -1) + "-01", fim = mes + "-" + String(ultimoDia(mes)).padStart(2, "0");
  const [m, r] = await Promise.all([
    db.from("mov").select("id,data,tipo,descricao,categoria,valor,meio,origem").eq("apagado", false).gte("data", ini).lte("data", fim).order("data", { ascending: false }),
    db.from("meta").select("chave,valor").in("chave", REL_CHAVES.map((k) => "rel_" + k)),
  ]);
  const rel: any = {};
  for (const x of r.data || []) { try { rel[x.chave.slice(4)] = JSON.parse(x.valor); } catch (_e) { /* ignora */ } }
  const { data: ult } = await db.from("mov").select("data").eq("apagado", false).order("data", { ascending: false }).limit(1);
  return { mes, mov: m.data || [], rel, ultimo_mov: ult?.[0]?.data || null };
}
export async function guardarMovs(movs: any[]) {
  let n = 0;
  for (const x of movs || []) {
    const valor = num(x.valor);
    if (!x.data || !["Entrada", "Saída"].includes(x.tipo) || valor === null) continue;
    const { data: ja } = await db.from("mov").select("id").eq("data", x.data).eq("tipo", x.tipo).eq("valor", valor).eq("descricao", x.descricao || "").eq("apagado", false).limit(1);
    if (ja?.length) continue;
    await db.from("mov").insert({ data: x.data, tipo: x.tipo, descricao: x.descricao || "", categoria: x.categoria || "Outros", valor, meio: x.meio || null, origem: "tarefa" });
    n++;
  }
  return n;
}

// ajudantes de valor e data
export const r2 = (v: number) => Math.round(v * 100) / 100;
export const dataOk = (d: unknown) => typeof d === "string" && /^\d{4}-\d{2}-\d{2}$/.test(d) && !isNaN(Date.parse(d + "T12:00:00Z"));
export const somaDias = (d: string, n: number) => { const x = new Date(d + "T12:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export function podeMexer(eu: any, quem: string) { return eu.papel === "admin" || quem === eu.quem; }
