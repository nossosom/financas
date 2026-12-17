// Servidor falso para os testes de tela: responde como as funções "financas" e "financas-banco" do Supabase,
// só com dados inventados. Nada aqui é dado real da casa (este repositório é público).
// na comparação de visual as duas versões usam o mesmo "agora" (VISUAL_AGORA)
const hoje = new Date((Number(process.env.VISUAL_AGORA) * 1000 || Date.now()) - 3 * 3600e3);
const dia = (n) => new Date(hoje.getTime() + n * 86400e3).toISOString().slice(0, 10);
const MES = dia(0).slice(0, 7);
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// "quem" é a chave da casa que o app usa para separar as contas de cada um
export const PESSOAS = {
  admin: { codigo: '9001', eu: { id: id(1), nome: 'Pessoa Admin', papel: 'admin', quem: 'Artur', perm: {} } },
  membro: { codigo: '9002', eu: { id: id(2), nome: 'Pessoa Membro', papel: 'membro', quem: 'Thassia', perm: {} } },
};
const quem = (codigo) => Object.values(PESSOAS).find((p) => p.codigo === String(codigo || ''));

const CONTAS = [
  { id: id(11), nome: 'Luz', dia: 10, valor: 250, variavel: true, quem: 'Artur', forma: 'pix', categoria: 'Casa', pix_chave: 'luz@exemplo.com', pix_tipo: 'email', pix_banco: 'Banco Teste', pix_nome: 'Empresa de Luz Teste', ativo: true, ordem: 0 },
  { id: id(12), nome: 'Escola', dia: 5, valor: 900, variavel: false, quem: 'Thassia', forma: 'boleto', categoria: 'Filhas', ativo: true, ordem: 1 },
  { id: id(13), nome: 'Cartão', dia: 20, valor: 1200, variavel: true, quem: 'Artur', forma: 'cartão', categoria: 'Cartão', ativo: true, ordem: 2 },
];
const LANC = [
  { id: id(21), conta_id: id(11), mes: MES, nome: 'Luz', vencimento: dia(3), valor: 250, quem: 'Artur', forma: 'pix', status: 'aberto' },
  { id: id(22), conta_id: id(12), mes: MES, nome: 'Escola', vencimento: dia(-2), valor: 900, quem: 'Thassia', forma: 'boleto', status: 'pago', pago_em: dia(-3), pago_por: 'Pessoa Membro', valor_pago: 900, pago_de: 'Conta Teste' },
  { id: id(23), conta_id: id(13), mes: MES, nome: 'Cartão', vencimento: dia(8), valor: 1200, quem: 'Artur', forma: 'cartão', status: 'conferir' },
];
const SALDOS = [{ conta: 'Conta Teste', saldo: 3500, data: dia(-1), fonte: 'app', ordem: 0, dono: 'Artur', pagavel: true }];
const MOV = [
  { id: id(31), data: dia(-1), tipo: 'saida', descricao: 'Mercado Teste', categoria: 'Mercado', valor: 123.45, meio: 'pix', origem: 'app' },
  { id: id(32), data: dia(-4), tipo: 'entrada', descricao: 'Show de teste', categoria: 'Trabalho', valor: 2000, meio: 'pix', origem: 'app' },
];

export function responder(funcao, corpo, desconhecidas) {
  const p = quem(corpo.codigo);
  if (funcao === 'financas-banco') return p && p.eu.papel === 'admin' ? [200, { contas: [] }] : [403, { erro: 'Só o admin' }];
  const a = corpo.acao;
  if (a === 'login') return p ? [200, { eu: p.eu }] : [401, { erro: 'Código não encontrado. Use o mesmo código do app Mercado.' }];
  if (!p) return [401, { erro: 'Código inválido', sair: true }];
  const admin = p.eu.papel === 'admin';
  switch (a) {
    case 'ver': return [200, { ver: 1 }];
    case 'estado': return [200, { ver: 1, eu: p.eu, mes: String(corpo.mes || MES).slice(0, 7), hoje: dia(0), lanc: LANC, contas: CONTAS,
      saldos: admin ? SALDOS : null, pagos_depois: [], pessoas: admin ? Object.values(PESSOAS).map((x) => x.eu) : null, config: {} }];
    case 'relatorio': return admin ? [200, { mes: String(corpo.mes || MES).slice(0, 7), mov: MOV, rel: {}, ultimo_mov: dia(-1) }] : [403, { erro: 'Os relatórios são só do Artur.' }];
    case 'historico': return [200, { log: [{ em: hoje.toISOString(), por: p.eu.nome, acao: 'pagar', detalhe: { nome: 'Escola' } }] }];
    case 'push_chave': return [200, { chave: '' }];
    default: desconhecidas?.add(a); return [200, { ok: true, ver: 2 }];
  }
}

export async function servidorFalso(page, desconhecidas = new Set()) {
  await page.route('**/functions/v1/**', async (route) => {
    const funcao = new URL(route.request().url()).pathname.split('/').pop();
    const corpo = JSON.parse(route.request().postData() || '{}');
    const [status, json] = responder(funcao, corpo, desconhecidas);
    await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(json) });
  });
  // a aba Mercado abre o app Mercado dentro do Finanças: aqui só uma página vazia
  await page.route('**/mercado/**', (r) => r.fulfill({ status: 200, contentType: 'text/html', body: '<!doctype html><title>Mercado</title>' }));
}
