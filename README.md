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
O app publicado fica em https://nossosom.github.io/financas/ (GitHub Pages deste repo, branch main, raiz). O endereço antigo https://nossosom.github.io/mercado/financas/ só redireciona para cá.

## Aba Mercado

Só no Finanças (Artur e Thassia): a aba Mercado abre `../mercado/?embed=1` num iframe. É o mesmo app e a mesma lista do Mercado; no modo embutido o menu dele vira abas no topo e some o "Sair". O app Mercado da Lia e da Tiê continua igual.

## Resumo do mês no celular

Função `financas-resumo` + pg_cron `financas-resumo` (8h): só para o admin, com o que entrou no mês, o que falta pagar (mesmo número do Pagar) e a próxima conta. Ao ligar os avisos em Mais, o app pede um resumo na hora para testar.

## Agência e conta

Na tela Saldo, ao tocar numa conta (ex.: BB conta corrente), o Artur vê:
- **Agência e conta**, com botão de copiar. Ele mesmo digita uma vez e fica guardado na tabela `fin_banco` do Supabase (RLS ligado, sem acesso público). Só a função `financas-banco` lê e grava, e só para código de admin. Os números nunca ficam no código, no repositório nem no celular; o histórico registra só que a conta mudou.
- **Sai desta conta no mês**: o que já foi pago por ela e os débitos automáticos em aberto (fatura do cartão BB, seguro).
- **No cartão Ourocard no mês** (só no BB): as contas que vão para a fatura do cartão BB.

Arquivos: `supabase/sql/04_dados_banco.sql`, `supabase/functions/financas-banco/index.ts`.
