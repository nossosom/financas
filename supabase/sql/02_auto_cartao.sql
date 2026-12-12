-- Contas que caem direto no cartão: marcadas como pagas sozinhas no dia da cobrança.
-- Regra do Artur (12/12/2026): "O que estiver pago na fatura do cartão pode marcar como pago sempre".
create or replace function public.fin_auto_cartao() returns integer
language plpgsql security definer set search_path = public as $$
declare
  hoje date := (now() at time zone 'America/Sao_Paulo')::date;
  ids uuid[];
  n integer;
begin
  with up as (
    update fin_lanc l set
      status = 'pago',
      pago_em = l.vencimento,
      pago_por = coalesce(l.quem, 'Artur'),
      valor_pago = l.valor,
      pago_de = coalesce(nullif(l.pago_de, ''), 'Cartão Ourocard'),
      obs = coalesce(nullif(l.obs, ''), 'Marcada sozinha: débito automático no cartão'),
      atualizado_em = now()
    where l.forma = 'cartao' and l.status = 'aberto'
      and coalesce(l.apagado, false) = false
      and l.vencimento is not null and l.vencimento <= hoje
    returning l.id
  ) select array_agg(id) into ids from up;
  n := coalesce(array_length(ids, 1), 0);
  if n > 0 then
    insert into fin_log(por, acao, detalhe)
      values ('Claude', 'auto_cartao', jsonb_build_object('ids', to_jsonb(ids), 'dia', hoje));
    perform fin_bump();
  end if;
  return n;
end $$;
revoke all on function public.fin_auto_cartao() from public, anon, authenticated;

-- Todo dia às 06:05 (Brasília) = 09:05 UTC
select cron.schedule('financas-cartao-auto', '5 9 * * *', $$select public.fin_auto_cartao()$$);
