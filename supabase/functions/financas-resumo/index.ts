// Finanças da Casa – resumo do mês no celular (Supabase Edge Function "financas-resumo")
// Todo dia às 8h (pg_cron "financas-resumo"): para o admin (Artur), o que entrou no mês,
// o que falta pagar e a próxima conta. A Thassia não recebe (ela não vê saldo nem entradas).
import { createClient } from "npm:@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

// Tabelas no esquema "financas" do banco (antes eram public.fin_*).
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { db: { schema: "financas" } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json" } });
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const ultimoDia = (mes: string) => { const [a, m] = mes.split("-").map(Number); return new Date(Date.UTC(a, m, 0)).getUTCDate(); };
const brl = (v: any) => v === null || v === undefined ? "sem valor" : "R$ " + Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const ddmm = (d: string) => d.slice(8, 10) + "/" + d.slice(5, 7);
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

async function resumo(quem: string) {
  const h = hoje(), mes = h.slice(0, 7), ini = mes + "-01", fim = mes + "-" + String(ultimoDia(mes)).padStart(2, "0");
  const [mv, ult, ab] = await Promise.all([
    db.from("mov").select("valor,categoria").eq("apagado", false).eq("tipo", "Entrada").gte("data", ini).lte("data", fim),
    db.from("mov").select("data").eq("apagado", false).order("data", { ascending: false }).limit(1),
    db.from("lanc").select("nome,valor,vencimento,forma,mes").eq("quem", quem).eq("status", "aberto").eq("apagado", false).lte("mes", mes).order("vencimento"),
  ]);
  const ent = (mv.data || []).filter((m: any) => !/transfer/i.test(m.categoria || "")).reduce((a: number, m: any) => a + Number(m.valor || 0), 0);
  const falta = (ab.data || []).filter((l: any) => l.mes === mes || l.vencimento < h);
  const tot = falta.reduce((a: number, l: any) => a + Number(l.valor || 0), 0);
  const atr = falta.filter((l: any) => l.vencimento < h).length;
  const prox = falta.find((l: any) => l.vencimento >= h && !/cart/i.test(l.forma || ""));
  const nm = MESES[Number(mes.slice(5, 7)) - 1];
  const title = nm[0].toUpperCase() + nm.slice(1) + ": entrou " + brl(ent) + " · falta " + brl(tot);
  const p: string[] = [];
  p.push(falta.length ? falta.length + (falta.length === 1 ? " conta em aberto" : " contas em aberto") + (atr ? " (" + atr + (atr === 1 ? " atrasada" : " atrasadas") + ")" : "") + "." : "Tudo pago neste mês.");
  if (prox) p.push("Próxima: " + prox.nome + ", " + (prox.vencimento === h ? "hoje" : ddmm(prox.vencimento)) + ", " + brl(prox.valor) + ".");
  const u = ult.data?.[0]?.data;
  if (u) p.push("Entradas até o extrato de " + ddmm(u) + ".");
  return { title, body: p.join(" "), tag: "resumo-" + h, url: "./?v=resumo" };
}

async function enviar(pessoaId: string, msg: any) {
  const { data: k } = await db.from("meta").select("chave,valor").in("chave", ["vapid_pub", "vapid_priv"]);
  const m: any = Object.fromEntries((k || []).map((x: any) => [x.chave, x.valor]));
  if (!m.vapid_pub || !m.vapid_priv) return 0;
  webpush.setVapidDetails("https://nossosom.github.io/financas/", m.vapid_pub, m.vapid_priv);
  const { data: subs } = await db.from("push").select("id,sub").eq("pessoa_id", pessoaId);
  let n = 0;
  for (const s of subs || []) {
    try { await webpush.sendNotification(s.sub, JSON.stringify(msg), { TTL: 20 * 3600, urgency: "normal" }); n++; }
    catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await db.from("push").delete().eq("id", s.id); else console.error("push", e?.statusCode); }
  }
  if (n) await db.from("push").update({ ult_envio: new Date().toISOString() }).eq("pessoa_id", pessoaId);
  return n;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let b: any = {};
  try { b = await req.json(); } catch (_e) { return out({ erro: "Pedido inválido" }, 400); }
  // pelo app: o admin pede o resumo agora (ao ligar os avisos); só vai para o celular dele
  if (b.codigo) {
    const { data: eu } = await db.from("pessoas").select("id,quem,papel").eq("codigo", String(b.codigo).trim()).maybeSingle();
    if (!eu || eu.papel !== "admin" || !eu.quem) return out({ erro: "Só para o admin" }, 403);
    const r = await resumo(eu.quem);
    return out({ ok: true, enviados: await enviar(eu.id, r) });
  }
  const { data: t } = await db.from("meta").select("valor").eq("chave", "tarefa_token").single();
  if (!b.token || b.token !== t?.valor) return out({ erro: "token inválido" }, 401);
  try {
    const h = hoje();
    const { data: adms } = await db.from("pessoas").select("id,nome,quem").eq("papel", "admin");
    const res: any[] = [];
    for (const p of adms || []) {
      if (!p.quem) continue;
      const r = await resumo(p.quem);
      if (b.ver) { res.push({ p: p.nome, ...r }); continue; }
      const { data: ja } = await db.from("meta").select("valor").eq("chave", "resumo_dia_" + p.id).maybeSingle();
      if (ja?.valor === h && !b.forcar) { res.push({ p: p.nome, ja: true }); continue; }
      const n = await enviar(p.id, r);
      if (n) await db.from("meta").upsert({ chave: "resumo_dia_" + p.id, valor: h });
      res.push({ p: p.nome, enviados: n });
    }
    return out({ ok: true, res });
  } catch (e: any) { return out({ erro: String(e?.message || e) }, 500); }
});
