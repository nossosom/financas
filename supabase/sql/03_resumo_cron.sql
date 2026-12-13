-- Resumo do mês no celular do admin, todo dia às 8h (Brasília) = 11:00 UTC.
-- Função: supabase/functions/financas-resumo (token das tarefas fica só no banco).
select cron.schedule('financas-resumo', '0 11 * * *', $$select net.http_post(url:='https://axbpgfktzmjtlntdhape.supabase.co/functions/v1/financas-resumo', body:=jsonb_build_object('token',(select valor from public.fin_meta where chave='tarefa_token')), timeout_milliseconds:=20000)$$);
