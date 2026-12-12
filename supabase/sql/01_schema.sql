-- Finanças da Casa – tabelas no mesmo projeto Supabase do BZD/Mercado, prefixo fin_
-- RLS ligado em tudo: só a função "financas" (service role) lê e grava.
create table if not exists fin_meta (chave text primary key, valor text, ver bigint default 0);
create table if not exists fin_pessoas (
  id uuid primary key default gen_random_uuid(), nome text not null, codigo text unique not null,
  papel text not null default 'membro', quem text not null, ordem int default 0, perm jsonb default '{}'::jsonb);
create table if not exists fin_contas (
  id uuid primary key default gen_random_uuid(), nome text not null, dia int, dia_txt text, valor numeric, variavel boolean default false,
  quem text not null default 'Artur', forma text default 'pix', categoria text default 'Casa',
  pix_chave text, pix_tipo text, pix_banco text, pix_nome text, como_pagar text,
  ativo boolean default true, ordem int default 0, criado_em timestamptz default now(), atualizado_em timestamptz default now());
create table if not exists fin_lanc (
  id uuid primary key default gen_random_uuid(), conta_id uuid references fin_contas(id), mes text not null,
  nome text not null, vencimento date, valor numeric, quem text not null default 'Artur', forma text,
  status text not null default 'aberto', pago_em date, pago_por text, valor_pago numeric, pago_de text, obs text,
  origem text default 'app', apagado boolean default false, criado_em timestamptz default now(), atualizado_em timestamptz default now());
create unique index if not exists fin_lanc_conta_mes on fin_lanc(conta_id, mes) where conta_id is not null;
create index if not exists fin_lanc_mes on fin_lanc(mes) where not apagado;
create table if not exists fin_saldos (
  conta text primary key, saldo numeric, data date, fonte text, ordem int default 0, dono text default 'Artur',
  pagavel boolean default true, atualizado_por text, atualizado_em timestamptz default now());
create table if not exists fin_log (id bigserial primary key, em timestamptz default now(), por text, acao text, detalhe jsonb);
create table if not exists fin_login_falhas (id bigserial primary key, ip text, em timestamptz default now());

alter table fin_meta enable row level security; alter table fin_pessoas enable row level security;
alter table fin_contas enable row level security; alter table fin_lanc enable row level security;
alter table fin_saldos enable row level security; alter table fin_log enable row level security;
alter table fin_login_falhas enable row level security;

create or replace function fin_bump() returns bigint language sql set search_path = public as $$
  update fin_meta set ver = ver + 1 where chave = 'ver' returning ver; $$;
revoke execute on function fin_bump() from anon, authenticated;

insert into fin_meta(chave, valor, ver) values ('ver', null, 1) on conflict do nothing;
insert into fin_meta(chave, valor, ver) values ('tarefa_token', replace(gen_random_uuid()::text,'-',''), 0) on conflict do nothing;
insert into fin_meta(chave, valor, ver) values ('config', '{"thassia_ve_saldo":false}', 0) on conflict do nothing;
-- Pessoas: mesmos códigos do app Mercado (copiados no banco, nunca no repositório)
insert into fin_pessoas(nome, codigo, papel, quem, ordem)
  select nome, codigo, case when nome='Artur' then 'admin' else 'membro' end, nome, ordem from mc_pessoas
  where nome in ('Artur','Thassia') on conflict do nothing;

-- Relatórios (dez/2026): movimentos dos extratos e dados do antigo painel (limites, metas, T-Cross, INSS, MEI em fin_meta rel_*)
create table if not exists fin_mov (
  id uuid primary key default gen_random_uuid(), data date not null, tipo text not null check (tipo in ('Entrada','Saída')),
  descricao text, categoria text default 'Outros', valor numeric not null, meio text, origem text default 'app',
  apagado boolean default false, criado_em timestamptz default now());
create index if not exists fin_mov_data on fin_mov(data) where not apagado;
alter table fin_mov enable row level security;
