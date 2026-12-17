// Finanças da Casa – servidor (Supabase Edge Function "financas")
// Tabelas no esquema "financas", no mesmo projeto do BZD/Mercado. Login por código (o mesmo do app Mercado).
import { CORS, out, db, hoje, mesDe, vencNoMes, num, bump, ver, config, veSaldo, log, gerarMes, estado, REL_CHAVES, relatorio, guardarMovs, podeMexer, r2, dataOk } from "./base.ts";
import { CATS_MOV, lerExtrato } from "./extrato.ts";
import { vapid, avisar, avisosDoDia } from "./avisos.ts";
// partes: base.ts (banco, datas, estado), extrato.ts (IA lê o extrato), avisos.ts (Web Push); aqui só as ações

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
      const { data: t } = await db.from("meta").select("valor").eq("chave", "tarefa_token").single();
      if (!b.token || b.token !== t?.valor) return out({ erro: "token inválido" }, 401);
      const mes = String(b.mes || mesDe(hoje()));
      if (acao === "tarefa_avisos") return out(await avisosDoDia(!!b.forcar));
      if (acao === "tarefa_ler") { await gerarMes(mes); return out(await estado({ papel: "admin", nome: "Tarefa", quem: "Artur" }, mes)); }
      if (acao === "tarefa_aplicar") {
        // b.pagos: [{id, valor_pago, pago_em, pago_de}] · b.saldos: [{conta, saldo, data, fonte}] · b.novos: [{nome, vencimento, valor, quem}]
        let n = 0;
        for (const p of b.pagos || []) {
          const { data: atual } = await db.from("lanc").select("id,status,valor").eq("id", p.id).maybeSingle();
          if (!atual || atual.status === "pago") continue;
          await db.from("lanc").update({ status: "pago", pago_em: p.pago_em || hoje(), valor_pago: num(p.valor_pago) ?? atual.valor, pago_de: p.pago_de || null, pago_por: "Tarefa", atualizado_em: agora }).eq("id", p.id);
          n++;
        }
        for (const s of b.saldos || []) {
          if (!s.conta) continue;
          await db.from("saldos").upsert({ conta: s.conta, saldo: num(s.saldo), data: s.data || hoje(), fonte: s.fonte || "tarefa", atualizado_por: "Tarefa", atualizado_em: agora });
          n++;
        }
        for (const x of b.novos || []) {
          if (!x.nome || !x.vencimento) continue;
          await db.from("lanc").insert({ mes: mesDe(x.vencimento), nome: x.nome, vencimento: x.vencimento, valor: num(x.valor), quem: x.quem || "Artur", origem: "tarefa", obs: x.obs || null });
          n++;
        }
        n += await guardarMovs(b.movs || []);
        for (const k of Object.keys(b.rel || {})) {
          if (!REL_CHAVES.includes(k)) continue;
          await db.from("meta").upsert({ chave: "rel_" + k, valor: JSON.stringify(b.rel[k]) });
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
      const { count } = await db.from("login_falhas").select("id", { count: "exact", head: true }).eq("ip", ip).gte("em", desde);
      if ((count || 0) >= 10) return out({ erro: "Muitas tentativas. Espere 15 minutos e tente de novo." }, 429);
      const { data: p } = await db.from("pessoas").select("id,nome,papel,quem,perm").eq("codigo", String(b.codigo || "").trim()).maybeSingle();
      if (!p) { await db.from("login_falhas").insert({ ip }); return out({ erro: "Código não encontrado. Use o mesmo código do app Mercado." }, 401); }
      return out({ eu: p });
    }

    const { data: eu } = await db.from("pessoas").select("id,nome,papel,quem,perm").eq("codigo", String(b.codigo || "")).maybeSingle();
    if (!eu) return out({ erro: "Código inválido", sair: true }, 401);
    const admin = eu.papel === "admin";

    if (acao === "ver") return out({ ver: await ver() });
    if (acao === "push_chave") return out({ chave: (await vapid()).vapid_pub });
    if (acao === "push_inscrever") {
      const sub = b.sub; if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth || !/^https:\/\//.test(sub.endpoint)) return out({ erro: "Inscrição inválida" }, 400);
      await db.from("push").upsert({ endpoint: sub.endpoint, pessoa_id: eu.id, sub: { endpoint: sub.endpoint, keys: { p256dh: sub.keys.p256dh, auth: sub.keys.auth } }, aparelho: String(b.aparelho || "").slice(0, 80) }, { onConflict: "endpoint" });
      const n = await avisar(eu.id, { title: "Avisos ligados", body: "Vou avisar aqui um dia antes de cada conta " + (eu.quem ? "sua " : "") + "vencer, às 8h.", tag: "teste" });
      return out({ ok: true, enviados: n });
    }
    if (acao === "push_sair") { await db.from("push").delete().eq("endpoint", String(b.endpoint || "")).eq("pessoa_id", eu.id); return out({ ok: true }); }
    if (acao === "estado") return out(await estado(eu, String(b.mes || mesDe(hoje())).slice(0, 7)));

    if (acao === "pagar" || acao === "desfazer") {
      const { data: l } = await db.from("lanc").select("*").eq("id", b.id).maybeSingle();
      if (!l) return out({ erro: "Conta não encontrada" }, 404);
      if (!podeMexer(eu, l.quem)) return out({ erro: "Essa conta é de outra pessoa." }, 403);
      const upd = acao === "pagar"
        ? { status: "pago", pago_em: b.pago_em || hoje(), valor_pago: num(b.valor_pago) ?? l.valor, pago_de: b.pago_de || null, pago_por: eu.nome, obs: b.obs ?? l.obs, atualizado_em: agora }
        : { status: l.mes < mesDe(hoje()) && l.origem === "painel" ? "conferir" : "aberto", pago_em: null, valor_pago: null, pago_de: null, pago_por: null, atualizado_em: agora };
      await db.from("lanc").update(upd).eq("id", l.id);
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
        const { data: l } = await db.from("lanc").select("quem").eq("id", d.id).maybeSingle();
        if (!l) return out({ erro: "Conta não encontrada" }, 404);
        if (!podeMexer(eu, l.quem)) return out({ erro: "Essa conta é de outra pessoa." }, 403);
        await db.from("lanc").update({ ...campos, atualizado_em: agora }).eq("id", d.id);
      } else {
        if (!campos.nome || !campos.vencimento) return out({ erro: "Preencha o nome e o vencimento." }, 400);
        await db.from("lanc").insert({ ...campos, quem: campos.quem || eu.quem, origem: "app" });
      }
      await log(eu.nome, acao, d);
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "lanc_apagar") {
      const { data: l } = await db.from("lanc").select("quem,nome").eq("id", b.id).maybeSingle();
      if (!l) return out({ erro: "Conta não encontrada" }, 404);
      if (!podeMexer(eu, l.quem)) return out({ erro: "Essa conta é de outra pessoa." }, 403);
      await db.from("lanc").update({ apagado: !b.voltar, atualizado_em: agora }).eq("id", b.id);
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
        const { data: c } = await db.from("contas").select("quem").eq("id", id).maybeSingle();
        if (!c) return out({ erro: "Conta não encontrada" }, 404);
        if (!podeMexer(eu, c.quem)) return out({ erro: "Essa conta é de outra pessoa." }, 403);
        await db.from("contas").update({ ...campos, atualizado_em: agora }).eq("id", id);
      } else {
        if (!campos.nome) return out({ erro: "Dê um nome para a conta." }, 400);
        const { data: mx } = await db.from("contas").select("ordem").order("ordem", { ascending: false }).limit(1);
        const { data: nova } = await db.from("contas").insert({ ...campos, quem: campos.quem || eu.quem, ordem: (mx?.[0]?.ordem || 0) + 1 }).select("id").single();
        id = nova?.id;
      }
      // leva a mudança para os lançamentos em aberto deste mês e dos próximos
      const { data: c } = await db.from("contas").select("*").eq("id", id).single();
      const mesAtual = mesDe(hoje());
      const { data: abertos } = await db.from("lanc").select("id,mes").eq("conta_id", id).eq("status", "aberto").gte("mes", mesAtual);
      for (const l of abertos || []) {
        await db.from("lanc").update({ nome: c.nome, valor: c.valor, quem: c.quem, forma: c.forma, vencimento: vencNoMes(l.mes, c.dia, c.dia_txt), atualizado_em: agora }).eq("id", l.id);
      }
      if (!d.id) await gerarMes(mesAtual);
      await log(eu.nome, acao, { id, ...campos });
      return out({ ok: true, id, ver: await bump() });
    }

    if (acao === "conta_apagar") {
      const { data: c } = await db.from("contas").select("quem,nome").eq("id", b.id).maybeSingle();
      if (!c) return out({ erro: "Conta não encontrada" }, 404);
      if (!podeMexer(eu, c.quem)) return out({ erro: "Essa conta é de outra pessoa." }, 403);
      await db.from("contas").update({ ativo: false, atualizado_em: agora }).eq("id", b.id);
      // some dos próximos meses; o mês atual continua como está
      await db.from("lanc").update({ apagado: true, atualizado_em: agora }).eq("conta_id", b.id).eq("status", "aberto").gt("mes", mesDe(hoje()));
      await log(eu.nome, acao, { id: b.id, nome: c.nome });
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "saldo_salvar") {
      const cfg = await config();
      if (!admin && !veSaldo(eu, cfg)) return out({ erro: "Sem acesso ao saldo." }, 403);
      if (!admin) return out({ erro: "Só o Artur atualiza o saldo." }, 403);
      if (!b.conta) return out({ erro: "Escolha a conta." }, 400);
      const { data: atual } = await db.from("saldos").select("conta,ordem,pagavel").eq("conta", b.conta).maybeSingle();
      await db.from("saldos").upsert({ conta: b.conta, saldo: num(b.saldo), data: b.data || hoje(), fonte: "informado no app por " + eu.nome, ordem: atual?.ordem ?? 9, pagavel: atual?.pagavel ?? true, atualizado_por: eu.nome, atualizado_em: agora });
      await log(eu.nome, acao, { conta: b.conta, saldo: b.saldo });
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "config_salvar" && admin) {
      const cfg = { ...(await config()), ...(b.config || {}) };
      await db.from("meta").upsert({ chave: "config", valor: JSON.stringify(cfg) });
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
      if (d.id) await db.from("mov").update(campos).eq("id", d.id);
      else {
        if (!campos.data || !campos.tipo || valor === null) return out({ erro: "Preencha data, tipo e valor." }, 400);
        await db.from("mov").insert({ ...campos, categoria: campos.categoria || "Outros", origem: "app" });
      }
      await log(eu.nome, acao, { nome: campos.descricao, ...campos });
      return out({ ok: true, ver: await bump() });
    }
    if (acao === "mov_apagar" && admin) {
      await db.from("mov").update({ apagado: !b.voltar }).eq("id", b.id);
      await log(eu.nome, acao, { id: b.id, voltar: !!b.voltar });
      return out({ ok: true, ver: await bump() });
    }
    if (acao === "rel_salvar" && admin) {
      if (!["limites", "metas"].includes(b.chave) || !Array.isArray(b.valor)) return out({ erro: "Não dá para mudar isso pelo app." }, 400);
      await db.from("meta").upsert({ chave: "rel_" + b.chave, valor: JSON.stringify(b.valor) });
      await log(eu.nome, acao, { nome: b.chave === "limites" ? "Limites do mês" : "Metas" });
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "extrato_ler") {
      if (!admin) return out({ erro: "Só o Artur manda extrato." }, 403);
      return out(await lerExtrato(b)); // só lê: nada muda até o Artur confirmar
    }
    if (acao === "extrato_aplicar" && admin) {
      const desf: any = { pagos: [], movs: [], saldo: null, fatura: null };
      for (const p of (b.pagos || []).slice(0, 60)) {
        const { data: l } = await db.from("lanc").select("id,status,valor,obs").eq("id", p.id).maybeSingle();
        if (!l || l.status === "pago") continue;
        await db.from("lanc").update({ status: "pago", pago_em: dataOk(p.pago_em) ? p.pago_em : hoje(), valor_pago: num(p.valor_pago) ?? l.valor, pago_de: p.pago_de || null, pago_por: eu.nome, obs: "Pago pelo extrato", atualizado_em: agora }).eq("id", l.id);
        desf.pagos.push({ id: l.id, status: l.status, obs: l.obs ?? null });
      }
      for (const x of (b.movs || []).slice(0, 400)) {
        const valor = num(x.valor);
        if (!dataOk(x.data) || !["Entrada", "Saída"].includes(x.tipo) || valor === null || valor <= 0) continue;
        const cat = CATS_MOV.includes(x.categoria) ? x.categoria : "Outros";
        const { data: nv } = await db.from("mov").insert({ data: x.data, tipo: x.tipo, descricao: String(x.descricao || "").slice(0, 160), categoria: cat, valor: r2(valor), meio: x.meio ? String(x.meio).slice(0, 40) : null, origem: "extrato" }).select("id").single();
        if (nv) desf.movs.push(nv.id);
      }
      if (b.saldo && b.saldo.conta) {
        const { data: s0 } = await db.from("saldos").select("conta,saldo,data,fonte,atualizado_por").eq("conta", b.saldo.conta).maybeSingle();
        const v = num(b.saldo.saldo);
        if (s0 && v !== null && dataOk(b.saldo.data)) {
          await db.from("saldos").update({ saldo: v, data: b.saldo.data, fonte: "extrato enviado por " + eu.nome, atualizado_por: eu.nome, atualizado_em: agora }).eq("conta", s0.conta);
          desf.saldo = s0;
        }
      }
      if (b.fatura && b.fatura.id) {
        const { data: l } = await db.from("lanc").select("id,valor,status").eq("id", b.fatura.id).maybeSingle();
        const v = num(b.fatura.valor);
        if (l && l.status === "aberto" && v !== null) { await db.from("lanc").update({ valor: v, atualizado_em: agora }).eq("id", l.id); desf.fatura = { id: l.id, valor: l.valor }; }
      }
      const n = desf.pagos.length + desf.movs.length + (desf.saldo ? 1 : 0) + (desf.fatura ? 1 : 0);
      await log(eu.nome, acao, { nome: b.nome || "extrato", pagos: desf.pagos.length, movs: desf.movs.length, saldo: !!desf.saldo });
      return out({ ok: true, n, desfazer: desf, ver: await bump() });
    }
    if (acao === "extrato_desfazer" && admin) {
      const d = b.d || {};
      for (const p of (d.pagos || []).slice(0, 60)) {
        const { data: l } = await db.from("lanc").select("id,status,pago_por,obs").eq("id", p.id).maybeSingle();
        if (!l || l.status !== "pago" || l.obs !== "Pago pelo extrato") continue;
        await db.from("lanc").update({ status: p.status === "conferir" ? "conferir" : "aberto", pago_em: null, valor_pago: null, pago_de: null, pago_por: null, obs: p.obs ?? null, atualizado_em: agora }).eq("id", l.id);
      }
      const ids = (d.movs || []).slice(0, 400);
      if (ids.length) await db.from("mov").update({ apagado: true }).in("id", ids).eq("origem", "extrato");
      if (d.saldo && d.saldo.conta) await db.from("saldos").update({ saldo: d.saldo.saldo, data: d.saldo.data, fonte: d.saldo.fonte, atualizado_por: d.saldo.atualizado_por, atualizado_em: agora }).eq("conta", d.saldo.conta).like("fonte", "extrato enviado%");
      if (d.fatura && d.fatura.id) await db.from("lanc").update({ valor: num(d.fatura.valor), atualizado_em: agora }).eq("id", d.fatura.id).eq("status", "aberto");
      await log(eu.nome, acao, { nome: "extrato" });
      return out({ ok: true, ver: await bump() });
    }

    if (acao === "historico") {
      const { data } = await db.from("log").select("em,por,acao,detalhe").order("em", { ascending: false }).limit(60);
      return out({ log: admin ? data : (data || []).filter((x: any) => x.por === eu.nome) });
    }

    return out({ erro: "Ação desconhecida ou sem permissão: " + acao }, 400);
  } catch (e) {
    return out({ erro: "Erro no servidor: " + ((e as Error).message || e) }, 500);
  }
});
