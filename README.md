# Finanças da Casa

App de celular (PWA) para as contas da casa: o que falta pagar no mês, botão **Paguei**, copiar a chave Pix e o saldo das contas.

- Página estática no GitHub Pages; servidor numa Edge Function do Supabase (`supabase/functions/financas`), tabelas `fin_*` (`supabase/sql/01_schema.sql`).
- Login pelo mesmo código do app Mercado.
- Os dados (contas, chaves Pix, saldos) ficam só no banco, nunca neste repositório.

## Próximas fases (planejadas)
- Aviso no celular no dia do vencimento.
- Tela da Thassia com as contas dela (condomínio e DAE).
- Ligação com o app Mercado (gastos de mercado no mês).
- As tarefas de finanças (Gmail e extrato do BB) gravam direto aqui pelas ações `tarefa_ler` e `tarefa_aplicar`.

## Publicação
O app publicado fica em https://nossosom.github.io/mercado/financas/ (pasta `financas/` do repo nossosom/mercado). Este repo é a fonte oficial: depois de mudar, copiar os arquivos do app para lá.
