# Finanças da Casa

App de celular (PWA) para as contas da casa: o que falta pagar no mês, botão **Paguei**, copiar a chave Pix e o saldo das contas.

- Página estática no GitHub Pages; servidor numa Edge Function do Supabase (`supabase/functions/financas`: `index.ts` só com as ações, `base.ts` banco, datas e estado do mês, `extrato.ts` a IA que lê o extrato, `avisos.ts` os avisos no celular), tabelas no esquema próprio `financas` (até 17/12/2026 eram `public.fin_*`). A estrutura atual fica em nossosom/bzd, `supabase/esquema/financas.sql`, e toda mudança vira migração em nossosom/bzd, `supabase/migrations` (um banco, um histórico só); `supabase/sql/` guarda a criação original. Para publicar o servidor: em nossosom/bzd, Actions > "Publicar funções do Mercado e do Finanças" > app `financas`.
- Login pelo mesmo código do app Mercado.
- Os dados (contas, chaves Pix, saldos) ficam só no banco, nunca neste repositório.

## Testes e publicação (mesmo modelo do app BZD)
- Todo envio roda o fluxo "Testar e publicar o site": `testes/estatico.mjs` (scripts compilam, arquivos existem, ids únicos, arquivo de código até 40 KB, sem exceção, nada de código grande dentro do HTML, nada com cara de segredo), código repetido (jscpd), as telas abertas como admin e membro com um servidor falso (`testes/falso.mjs`, só dados inventados) e as funções do servidor compilando.
- O código do app fica em partes `app-*.js` (scripts comuns, mesmas variáveis globais), carregadas em ordem pelo `index.html`: base, folha, resumo, extrato, detalhes, início. O visual fica em `app.css` e `app-detalhes.css`, nessa ordem. `testes/ordem.mjs` confere que nada que roda na carga usa função ou variável de uma parte que vem depois.
- O fluxo "Comparar visual" tira foto das telas principais (tema claro e escuro) da versão anterior e da nova e falha se algum pixel mudar. Serve para limpezas e divisões que não deveriam mexer no visual.
- Se tudo passar no ramo principal, publica o site com as versões de cache geradas sozinhas (`ferramentas/versoes.mjs`): não precisa subir `?v=` nem o nome do cache à mão.
- Rodar aqui: `cd testes && npm ci && npm test`.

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
- **Agência e conta**, com botão de copiar. Ele mesmo digita uma vez e fica guardado na tabela `financas.banco` do Supabase (RLS ligado, sem acesso público). Só a função `financas-banco` lê e grava, e só para código de admin. Os números nunca ficam no código, no repositório nem no celular; o histórico registra só que a conta mudou.
- **Sai desta conta no mês**: o que já foi pago por ela e os débitos automáticos em aberto (fatura do cartão BB, seguro).
- **No cartão Ourocard no mês** (só no BB): as contas que vão para a fatura do cartão BB.

Arquivos: `supabase/sql/04_dados_banco.sql`, `supabase/functions/financas-banco/index.ts`.
