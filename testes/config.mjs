// O que muda de um app para outro nos testes (o resto é igual ao modelo do app BZD).
export const CONFIG = {
  app: 'financas',
  pastas: ['.'],
  sw: ['sw.js'],
  // arquivos que já passavam de 40 KB quando o teste entrou: só podem diminuir (o certo é dividir)
  teto: { 'app.js': 147000, 'app.css': 41000, 'supabase/functions/financas/index.ts': 41500 },
};
