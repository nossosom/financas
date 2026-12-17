// Finanças da Casa – servidor: avisos no celular (Web Push)
import webpush from "npm:web-push@3.6.7";
import { db, hoje, mesDe, somaDias, gerarMes } from "./base.ts";

let VAP: any = null;
export async function vapid() {
  if (VAP) return VAP;
  const { data } = await db.from("meta").select("chave,valor").in("chave", ["vapid_pub", "vapid_priv"]);
  const m: any = Object.fromEntries((data || []).map((x: any) => [x.chave, x.valor]));
  if (!m.vapid_pub || !m.vapid_priv) {
    // primeira vez: as chaves nascem aqui no servidor e ficam só no banco
    const k = webpush.generateVAPIDKeys();
    await db.from("meta").upsert([{ chave: "vapid_pub", valor: k.publicKey }, { chave: "vapid_priv", valor: k.privateKey }], { onConflict: "chave", ignoreDuplicates: true });
    const { data: d2 } = await db.from("meta").select("chave,valor").in("chave", ["vapid_pub", "vapid_priv"]);
    for (const x of d2 || []) m[x.chave] = x.valor;
  }
  webpush.setVapidDetails("https://nossosom.github.io/mercado/financas/", m.vapid_pub, m.vapid_priv);
  VAP = m; return m;
}
export async function avisar(pessoaId: string, msg: { title: string; body: string; tag?: string; url?: string }) {
  await vapid();
  const { data: subs } = await db.from("push").select("id,sub").eq("pessoa_id", pessoaId);
  let n = 0;
  for (const s of subs || []) {
    try { await webpush.sendNotification(s.sub, JSON.stringify(msg), { TTL: 20 * 3600, urgency: "normal" }); n++; }
    catch (e: any) { if (e?.statusCode === 404 || e?.statusCode === 410) await db.from("push").delete().eq("id", s.id); else console.error("push", e?.statusCode, e?.body || String(e)); }
  }
  if (n) await db.from("push").update({ ult_envio: new Date().toISOString() }).eq("pessoa_id", pessoaId);
  return n;
}
export const brlS = (v: any) => v === null || v === undefined ? "sem valor" : "R$ " + Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
export async function avisosDoDia(forcar = false) {
  const h = hoje(), am = somaDias(h, 1);
  if (!forcar) {
    const { data: ult } = await db.from("meta").select("valor").eq("chave", "avisos_dia").maybeSingle();
    if (ult?.valor === h) return { ja: true };
  }
  await gerarMes(mesDe(h)); if (mesDe(am) !== mesDe(h)) await gerarMes(mesDe(am));
  const { data: subs } = await db.from("push").select("pessoa_id");
  const ids = [...new Set((subs || []).map((x: any) => x.pessoa_id))];
  const res: any[] = [];
  for (const id of ids) {
    const { data: p } = await db.from("pessoas").select("id,nome,quem").eq("id", id).maybeSingle();
    if (!p?.quem) continue;
    const { data: ls } = await db.from("lanc").select("nome,valor,vencimento,forma").eq("quem", p.quem).eq("status", "aberto").eq("apagado", false).in("vencimento", [h, am]).order("valor", { ascending: false });
    const it = (ls || []).filter((l: any) => !/cart/i.test(l.forma || ""));
    if (!it.length) { res.push({ p: p.nome, n: 0 }); continue; }
    const hj = it.filter((l: any) => l.vencimento === h), amn = it.filter((l: any) => l.vencimento === am);
    const tot = it.reduce((a: number, l: any) => a + Number(l.valor || 0), 0);
    const title = it.length === 1 ? (hj.length ? "Vence hoje: " : "Vence amanhã: ") + it[0].nome
      : (hj.length && amn.length ? it.length + " contas vencem hoje e amanhã" : it.length + " contas vencem " + (hj.length ? "hoje" : "amanhã")) + " · " + brlS(tot);
    const body = it.length === 1 ? brlS(it[0].valor) + ". Toque para pagar ou copiar o Pix."
      : it.slice(0, 4).map((l: any) => l.nome + " " + brlS(l.valor) + (hj.length && amn.length ? (l.vencimento === h ? " (hoje)" : " (amanhã)") : "")).join(" · ") + (it.length > 4 ? " e mais " + (it.length - 4) : "");
    res.push({ p: p.nome, n: it.length, enviados: await avisar(p.id, { title, body, tag: "venc-" + h, url: "./?v=pagar" }) });
  }
  // só conta como feito quando havia celular inscrito (assim quem ligar os avisos de manhã ainda recebe no mesmo dia)
  if (ids.length) await db.from("meta").upsert({ chave: "avisos_dia", valor: h });
  return { ok: true, res };
}
