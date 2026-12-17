// Finanças da Casa – agência e conta de cada conta bancária (Supabase Edge Function "financas-banco")
// Só o admin (Artur) vê e grava. Os números ficam na tabela financas.banco, nunca no código.
import { createClient } from "npm:@supabase/supabase-js@2";

// Tabelas no esquema "financas" do banco (antes eram public.fin_*).
const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { db: { schema: "financas" } });
const CORS = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type", "Access-Control-Allow-Methods": "POST, OPTIONS" };
const out = (o: unknown, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...CORS, "Content-Type": "application/json", "Cache-Control": "no-store" } });
// só dígitos, x/X (dígito verificador), ponto, hífen e espaço; até 20 caracteres
const limpa = (v: unknown) => String(v ?? "").trim().slice(0, 20);
const valido = (v: string) => v === "" || /^[0-9xX.\- ]{1,20}$/.test(v);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  let b: any = {};
  try { b = await req.json(); } catch (_e) { return out({ erro: "Pedido inválido" }, 400); }

  // mesmo limite do login: 10 códigos errados em 15 minutos bloqueiam o IP
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] || "?";
  const desde = new Date(Date.now() - 15 * 60e3).toISOString();
  const { count } = await db.from("login_falhas").select("id", { count: "exact", head: true }).eq("ip", ip).gte("em", desde);
  if ((count || 0) >= 10) return out({ erro: "Muitas tentativas. Espere 15 minutos e tente de novo." }, 429);
  const { data: eu } = await db.from("pessoas").select("id,nome,papel").eq("codigo", String(b.codigo || "").trim()).maybeSingle();
  if (!eu) { await db.from("login_falhas").insert({ ip }); return out({ erro: "Código não encontrado." }, 401); }
  if (eu.papel !== "admin") return out({ erro: "Só o Artur vê os dados das contas." }, 403);

  try {
    if (b.acao === "salvar") {
      const conta = String(b.conta || "").trim().slice(0, 60);
      if (!conta) return out({ erro: "Escolha a conta." }, 400);
      const { data: s } = await db.from("saldos").select("conta").eq("conta", conta).maybeSingle();
      if (!s) return out({ erro: "Conta não encontrada." }, 404);
      const agencia = limpa(b.agencia), numero = limpa(b.numero), banco = String(b.banco ?? "").trim().slice(0, 40);
      if (!valido(agencia) || !valido(numero)) return out({ erro: "Use só números, X, ponto ou hífen." }, 400);
      await db.from("banco").upsert({ conta, banco: banco || null, agencia: agencia || null, numero: numero || null, atualizado_por: eu.nome, atualizado_em: new Date().toISOString() });
      // o histórico guarda só que mudou, nunca os números
      await db.from("log").insert({ por: eu.nome, acao: "banco_salvar", detalhe: { conta } });
    }
    const { data } = await db.from("banco").select("conta,banco,agencia,numero,atualizado_em");
    return out({ ok: true, contas: data || [] });
  } catch (e) {
    return out({ erro: "Não consegui agora. Tente de novo." }, 500);
  }
});
