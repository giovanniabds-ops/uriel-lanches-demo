// Demonstração: mesmas regras, telas e fila de impressão do sistema de verdade, sem servidor nem impressora.
import { iniciar } from './app.js';
import { Memoria } from './nucleo/memoria.js';
import { semear, executar, visao, caixa, atalhos } from './nucleo/nucleo.js';
import { FilaDeImpressao } from './nucleo/fila-impressao.js';
import { Aviso, diaDeTrabalho } from './nucleo/util.js';
import { Atendimento, chegou, lerConversa, conferirRascunho, oQueFalta } from './nucleo/atendimento.js';
import { painel } from './nucleo/custos.js';
import { lerMensagem } from './nucleo/mensagem.js';

const PESSOAS = [{ id: 'u1', nome: 'Danilo', funcao: 'dono', ativo: true }, { id: 'u2', nome: 'Ana', funcao: 'atendente', ativo: true }, { id: 'u3', nome: 'Chapa', funcao: 'chapa', ativo: true }];
const INTEGRACAO = { nome: 'Integração', funcao: 'sistema' }, GUARDA = 'uriel-demo-7', MIN = 60e3;
// Prazo da demonstração: vale até o fim deste dia, em Cuiabá. Para mudar, troque só esta linha.
const ATE = '2026-12-28';
const FIM = Date.parse(ATE + 'T23:59:59-04:00'), ATE_BR = ATE.split('-').reverse().join('/'), acabou = () => Date.now() > FIM;
if (acabou()) {
  try { localStorage.removeItem(GUARDA); } catch {}
  document.getElementById('app').innerHTML = `<div id="entrar"><h1><img class="emblema" src="emblema.svg" width="186" height="214" alt="Uriel Lanches e Cachorro Quente"></h1><div class="quem"><h2>Demonstração encerrada</h2><p>Ela ficou no ar até ${ATE_BR}. Para ver de novo, fale com quem te mandou este link.</p></div></div>`;
  await new Promise(() => {}); // para aqui: não monta o sistema
}
setInterval(() => { if (acabou()) location.reload(); }, 20e3);
const cardapio = await (await fetch('dados/cardapio.json')).json();
let mudou = () => {}, usuario = null, papel = true, b, fila, atende, seq = 0;
// ---------- conversa de exemplo: cliente e respostas prontos. No sistema de verdade quem responde é a IA. ----------
const espere = ms => new Promise(r => setTimeout(r, ms)), CLIENTES = [
  { nome: 'Patrícia', fala: 'Oi, boa noite! Quero 2 x-bacon sem tomate e 1 coca lata', faltou: 'Vou retirar. Meu nome é Patrícia, pago no pix' },
  { nome: 'Rogério', fala: 'boa noite, me vê 1 x-calabresa com ovo e 1 guaraná lata', faltou: 'entregar na Rua das Mangueiras, 120, casa 2. nome: Rogério. dinheiro, troco para 100' },
  { nome: 'Lúcia', fala: 'Oi! Vocês fazem festa de aniversário para 40 pessoas?' },
];
let quem = 0;
const falou = (cliente, nome, texto) => { chegou(b, { tipo: 'mensagem', wa: 'demo' + Date.now() + Math.random(), idLoja: 'demo', loja: 'número de exemplo', cliente, telefone: '', nome, texto, em: Date.now() }); mudou(); };
function clienteResponde(id, m) {
  const c = b.ler('conversas', id), g = CLIENTES.find(x => c?.cliente.startsWith(x.nome)); if (!c || !g || c.msgs.at(-1)?.de === 'cliente') return; const minhas = c.msgs.filter(x => x.de === 'cliente').length;
  if (/Confira seu pedido/.test(m.texto)) falou(c.cliente, c.nome, 'sim'); else if (g.faltou && minhas === 1) falou(c.cliente, c.nome, g.faltou);
}
async function pensar(x) {
  await espere(900); const { produtos, adicionais } = visao(b, PESSOAS[0]), dele = x.msgs.filter(m => m.de === 'cliente').map(m => m.texto), r = lerMensagem(dele.filter(t => !/^sim\W*$/i.test(t)).join('\n'), produtos, adicionais), pedido = { ...r, troco: +r.troco || null }, falta = oQueFalta(conferirRascunho(b, pedido).rascunho);
  if (!r.itens.length) return { acao: 'chamar_pessoa', pedido, motivo: 'Pergunta que a IA não sabe responder', resposta: 'Vou chamar alguém da equipe para te responder aqui mesmo.' };
  if (/^sim\W*$/i.test(dele.at(-1))) return { acao: 'cliente_confirmou', pedido, resposta: '', motivo: '' };
  return falta.length ? { acao: 'conversar', pedido, motivo: '', resposta: 'Anotado! Me diga seu nome, se vai retirar ou se é entrega (com o endereço), e como vai pagar.' } : { acao: 'mostrar_resumo', pedido, resposta: '', motivo: '' };
}
const jobs = new Map();
const impressora = {
  estadoImpressora: () => ({ ok: papel, motivo: papel ? null : 'Sem papel' }),
  enviar() { jobs.set(++seq, Date.now()); return { trabalho: seq }; },
  estadoTrabalho: (n, t) => ({ situacao: Date.now() - (jobs.get(t) ?? 0) > 1500 ? 'saiu' : 'imprimindo', motivo: null }),
};
const guardar = () => { try { localStorage.setItem(GUARDA, JSON.stringify({ dia: diaDeTrabalho(Date.now()), em: Date.now(), c: [...b.colecoes].map(([n, m]) => [n, [...m.values()]]) })); } catch {} };

function exemplos() {
  const t = Date.now(), [dono, ana, chapa] = PESSOAS;
  let piso = t; while (t - piso < 300 * MIN && diaDeTrabalho(piso - 5 * MIN) === diaDeTrabalho(t)) piso -= 5 * MIN; // de manhã cedo, os exemplos não caem no dia de ontem
  const faz = (u, c, d, min) => executar(b, u, c, d, Math.max(piso, t - min * MIN));
  const it = (produto, qtd = 1, sem = [], mais = [], obs = '') => ({ produto, qtd, sem, mais, obs });
  faz(dono, 'configurarImpressora', { nome: 'Bematech MP-4200 TH (demonstração)', testada: true }, 300);
  faz(dono, 'configurarLoja', { mesas: 8, frase: 'Obrigado e volte sempre!' }, 300);
  for (const id of ['a1', 'a2', 'a3']) faz(ana, 'marcarRotina', { id, feito: true }, 295);
  for (const [id, qtd, min] of [['hamburguer', 60, 20], ['bacon', 19, 12], ['pao', 45, 30], ['pao-de-hamburgao', 20, 10], ['salsicha', 34, 15], ['coca-cola-lata', 6, 12], ['mussarela', 40, 15]]) faz(dono, 'salvarEstoque', { id, qtd, min }, 290);
  for (const [item, paguei, rende] of [['pao', 3000, 40], ['hamburguer', 6000, 40], ['bacon', 4200, 60], ['presunto', 2400, 60], ['queijo', 3600, 60], ['alface', 600, 40], ['tomate', 900, 45], ['coca-cola-lata', 4200, 12]]) faz(dono, 'comprei', { id: 'exemplo-compra-' + item, item, paguei, rende }, 285);
  faz(dono, 'conferirGaveta', { dia: diaDeTrabalho(t), troco: 10000 }, 280);
  [['Pão da padaria', 8500, false], ['Gelo', 2000, true], ['Motoboy', 4000, true]].forEach(([oque, valor, gaveta], n) => faz(dono, 'lancarGasto', { id: 'exemplo-gasto-' + n, oque, valor, gaveta }, 250 - n * 40));
  // Chave, bairros e motoboys inventados: example.com é um endereço reservado, que ninguém pode ter.
  faz(dono, 'salvarPix', { tipo: 'email', chave: 'pix-de-exemplo@example.com', nome: 'Loja de Exemplo', cidade: 'Cuiabá' }, 285);
  [['Bairro do Exemplo', 500], ['Jardim Fictício', 700], ['Vila Inventada', 1000]].forEach(([nome, taxa], n) => faz(dono, 'salvarBairro', { novo: 'exemplo-' + n, nome, taxa }, 285));
  ['Motoboy Um', 'Motoboy Dois'].forEach((nome, n) => faz(dono, 'salvarMotoboy', { novo: 'exemplo-' + n, nome }, 285));
  const novo = (n, min, d) => faz(ana, 'criarPedido', { id: 'exemplo-' + n, tipo: 'mesa', canal: 'Balcão', ...d }, min), anda = (p, min, ...passos) => { let de = 'novo'; for (const para of passos) { faz(chapa, 'mudarSituacao', { id: p.id, de, para }, min -= 6); de = para; } };
  anda(novo(1, 95, { quem: 'Mesa 2', itens: [it('p5', 2), it('p45', 2)], pagamento: 'Pix', pago: true }), 95, 'pronto', 'entregue');
  anda(novo(2, 82, { tipo: 'retirada', quem: 'Rogério', canal: 'WhatsApp', telefone: '65 90000-0143', itens: [it('p13', 1, ['ovo']), it('p41')], pagamento: 'Cartão', pago: true }), 82, 'pronto', 'entregue');
  anda(novo(3, 70, { quem: 'Mesa 5', itens: [it('p9'), it('p0', 2)], pagamento: 'Dinheiro', pago: true }), 70, 'pronto', 'entregue');
  anda(novo(4, 41, { tipo: 'entrega', canal: 'B2', quem: 'Patrícia', endereco: 'Rua das Mangueiras, 120, casa 2', telefone: '65 90000-0142', taxa: 700, itens: [it('p31', 2), it('p41')], pagamento: 'Dinheiro', pago: false, trocoPara: 10000 }), 41, 'pronto', 'saiu');
  faz(ana, 'trocarMotoboy', { id: 'exemplo-4', motoboy: 'n-exemplo-0' }, 29);
  novo(5, 18, { quem: 'Mesa 1', itens: [it('p3', 1, ['tomate'], ['catupiry'], 'Bem passado'), it('p5'), it('p42', 2)] });
  executar(b, INTEGRACAO, 'pedidoExterno', { canal: 'iFood', idExterno: 'exemplo-1', tipo: 'entrega', quem: 'Marina', pagamento: 'iFood (online)', pago: true, exemplo: true, itens: [{ produto: 'p34', preco: 3300, qtd: 1, sem: ['salada'], mais: [{ nome: 'Bacon', preco: 600 }] }, { produto: 'p45', preco: 800, qtd: 1 }] }, t - 9 * MIN);
  novo(6, 3, { quem: 'Mesa 4', itens: [it('p5', 2, ['alface', 'tomate']), it('p11')] });
  novo(7, 2, { quem: 'Mesa 1', itens: [it('p41')] }); // segundo pedido da mesma mesa: vira uma conta só
  b.transacao(() => b.todos('trabalhos').forEach(x => b.gravar('trabalhos', { ...x, estado: 'feito' })));
}
function montar(novo) {
  fila?.parar(); b = new Memoria(); let g = null; try { g = novo ? null : JSON.parse(localStorage.getItem(GUARDA)); } catch {}
  if (g && Date.now() - g.em < 6 * 3600e3 && g.dia === diaDeTrabalho(Date.now())) for (const [n, l] of g.c) b.colecoes.set(n, new Map(l.map(o => [o.id, o])));
  else { semear(b, cardapio); exemplos(); }
  b.persistir = () => setTimeout(guardar); papel = true;
  fila = new FilaDeImpressao(b, impressora, () => mudou()); fila.iniciar(); guardar();
  atende?.parar(); atende = new Atendimento({ banco: b, pensar, espera: () => null, enviar: async (c, m) => { await espere(600); setTimeout(() => clienteResponde(c.id, m), 2600); return { wa: 'demo' }; }, avisar: () => mudou(), criar(d, u) { executar(b, u, 'criarPedido', d); fila.rodar(); } }); atende.iniciar();
}
montar(false);

const pick = l => l[Math.random() * l.length | 0], logado = () => { if (!usuario) throw new Aviso('Escolha quem está usando.', 'entrar'); return usuario; };
iniciar({
  demo: {
    cliente() { const g = CLIENTES[quem++ % CLIENTES.length]; falou(g.nome + Date.now(), g.nome, g.fala); },
    ate: ATE_BR.slice(0, 5), temPapel: () => papel, papel(x) { papel = x; fila.rodar(); mudou(); }, recomecar() { montar(true); mudou(); },
    simular(canal) {
      const L = visao(b, PESSOAS[0]).produtos.filter(p => p.ativo && !p.esgotado), l = pick(L.filter(p => !p.bebida)), d = pick(L.filter(p => p.bebida)), bacon = b.ler('adicionais', 'bacon');
      executar(b, INTEGRACAO, 'pedidoExterno', { canal, idExterno: 'simulado-' + Date.now(), tipo: 'entrega', quem: pick(['Marina', 'Diego', 'Patrícia', 'Lucas', 'Renata']), pagamento: canal === 'iFood' ? 'iFood (online)' : 'Pix', pago: true, exemplo: true,
        itens: [{ produto: l.id, preco: l.preco, qtd: 1, mais: Math.random() < .5 ? [{ nome: bacon.nome, preco: bacon.preco }] : [] }, ...(d ? [{ produto: d.id, preco: d.preco, qtd: 1 }] : [])] });
      fila.rodar(); mudou();
    },
  },
  eu: async () => ({ usuario, primeiro: false, local: true, pessoas: PESSOAS }), entrar: async id => { usuario = PESSOAS.find(p => p.id === id); }, sair: async () => { usuario = null; },
  estado: async () => ({ ...structuredClone(visao(b, logado())), situacaoImpressora: fila.situacao, temZap: usuario?.funcao !== 'chapa' }),
  painel: async () => painel(b), conversa: async id => structuredClone(lerConversa(b, logado(), id)),
  lerPedido: async t => { await espere(500); const { produtos, adicionais } = visao(b, logado()); return { ...lerMensagem(t, produtos, adicionais), aviso: '' }; },
  fazer: async (c, d) => { const r = executar(b, logado(), c, d); fila.rodar(); atende.rodar(); return r ? { id: r.id, num: r.num } : {}; },
  atalhos: async () => structuredClone(atalhos(b, logado())), caixa: async dia => caixa(b, logado(), dia), impressoras: async () => [{ nome: 'Bematech MP-4200 TH (demonstração)', padrao: true }], equipe: async () => PESSOAS, celulares: async () => [],
  salvarPessoa: async () => { throw new Aviso('Na demonstração a equipe é fixa. No sistema de verdade, você cadastra cada um com seu PIN.'); },
  aoMudar(f) { mudou = f; },
});
