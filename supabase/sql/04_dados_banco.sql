-- Agência e número de cada conta do Artur (ex.: BB conta corrente).
-- Os números ficam só aqui no banco: nunca no código nem no repositório.
-- Lidos e gravados só pela função "financas-banco", e só por quem entra com código de admin.
create table if not exists public.fin_banco (
  conta text primary key,           -- mesmo nome de fin_saldos.conta
  banco text,
  agencia text,
  numero text,
  atualizado_por text,
  atualizado_em timestamptz default now()
);
alter table public.fin_banco enable row level security;
revoke all on public.fin_banco from anon, authenticated, public;
