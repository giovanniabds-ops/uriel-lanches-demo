// Regras do sistema. Roda igual no notebook do carrinho e na demonstração: não toca em rede, disco nem tela.
import { Aviso, diaDeTrabalho, reais, chave } from './util.js';
import { ingredientes, consumo, itensDeEstoque } from './receita.js';
import { MODOS } from './bytes.js';
import { numeroZap } from './whatsapp.js';
import { COMANDOS_ATENDIMENTO, pedidoAceito, esperaPedido, etapaMudou, verConversas, faxinaConversas, configAtendimento } from './atendimento.js';
import { COMANDOS_CUSTOS, custoDoLanche, costumaSair, perdasDoDia } from './custos.js';
import { texto, inteiro, um, achar, id, proximo } from './campos.js';
import { PAGAMENTOS, COMANDOS_DE_DINHEIRO, lancar, devolver, aoAndar, falta, recebido, porForma, listar, acertos, cadastros, semDinheiro, limparRecebimentos } from './dinheiro.js';
export { PAGAMENTOS };
import { COZINHA, conferirFalta, porqueEsgotado, visaoCozinha, faxinaCozinha } from './cozinha.js';
export { espera } from './cozinha.js';

export const FUNCOES = { dono: 'Dono', atendente: 'Atendente', chapa: 'Chapa' };
export const CANAIS = ['Balcão', 'WhatsApp', 'B2'];
export const TIPOS = ['mesa', 'retirada', 'entrega'];
const ABERTOS = ['novo', 'pronto', 'saiu'];
const PASSOS = { novo: ['pronto'], pronto: ['saiu', 'entregue', 'novo'], saiu: ['entregue', 'pronto'], entregue: ['pronto', 'saiu'], cancelado: [] };
const H = 3600e3;

const dinheiro = (b, p, tipo, valor, quem, agora, dia) => lancar(b, p, tipo, p.pagamento, valor, quem, agora, dia);
const DUVIDOSOS = ['aguardando', 'conferir'];
export const acabou = (x, agora) => !!x.esgotado && x.esgotado === diaDeTrabalho(agora); // "esgotado" guarda o dia: volta sozinho no dia seguinte
// Marca curta do conteúdo que o celular mandou, para saber se um reenvio é o mesmo pedido ou um pedido mudado.
function marca(d) {
  const itens = (Array.isArray(d.itens) ? d.itens : []).map(i => [i.produto, i.qtd, [...(i.sem ?? [])].sort(), [...(i.mais ?? [])].sort(), String(i.obs ?? '').trim()]);
  const s = JSON.stringify([itens, d.tipo, d.canal ?? 'Balcão', d.quem, d.endereco ?? '', d.telefone ?? '', d.taxa ?? 0, d.pagamento ?? '', !!d.pago, d.trocoPara ?? null, !!d.jaImpresso]);
  let a = 0xdeadbeef, c = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) { const x = s.charCodeAt(i); a = Math.imul(a ^ x, 2654435761); c = Math.imul(c ^ x, 1597334677); }
  return (a >>> 0).toString(36) + (c >>> 0).toString(36);
}

export const lojaPadrao = () => ({ id: 'loja', nome: 'Uriel Lanches', impressora: { nome: '', modo: 'bema', colunas: 48, acentos: false, vias: 1, testada: false } });

// Põe o cardápio de dados/cardapio.json no banco, uma vez só. Depois quem manda é o que foi editado na tela.
export function semear(b, cardapio) {
  b.transacao(() => {
    if (!b.ler('config', 'loja')) b.gravar('config', lojaPadrao());
    // Banco feito antes de existir o livro do dinheiro: monta o livro com o que já foi recebido.
    if (!b.ler('contador', 'dinheiro')) for (const p of b.todos('pedidos')) if (p.pago && p.situacao !== 'cancelado') dinheiro(b, p, 'recebeu', p.total, p.historico?.[0]?.quem ?? '', p.pagoEm ?? p.em);
    if (b.todos('produtos').length) return;
    cardapio.produtos.forEach((p, ordem) => b.gravar('produtos', {
      id: p.id, categoria: p.categoria, numero: p.numero ?? '', nome: p.nome, descricao: p.descricao ?? '', preco: p.preco, ordem,
      esgotado: '', ativo: true, artesanal: /artesanal/i.test(p.categoria), bebida: /bebida/i.test(p.categoria),
    }));
    cardapio.adicionais.forEach((a, ordem) => b.gravar('adicionais', { id: chave(a.nome), nome: a.nome, preco: a.preco, ordem, esgotado: '', ativo: true }));
  });
}

function imprimir(b, pedido, tipo, agora) {
  const vias = tipo === 'comanda' ? b.ler('config', 'loja').impressora.vias : 1;
  for (let v = 1; v <= vias; v++) {
    const n = proximo(b, 'impressao');
    b.gravar('trabalhos', { id: 't' + n, n, pedido: pedido?.id ?? null, num: pedido?.num ?? null, tipo, estado: 'aguardando', motivo: '', tentativas: 0, proxima: 0, em: agora });
  }
}
function mexerEstoque(b, gasto, sinal) {
  for (const [k, n] of Object.entries(gasto)) {
    const e = b.ler('estoque', k);
    if (e?.qtd != null) b.gravar('estoque', { ...e, qtd: e.qtd + sinal * n });
  }
}
function salvarPedido(b, dados, quem, agora, comComanda = true) {
  const dia = diaDeTrabalho(agora), n = proximo(b, dia);
  const p = b.gravar('pedidos', { ...dados, num: n, dia, em: agora, situacao: 'novo', historico: [{ em: agora, quem, situacao: 'novo' }] });
  mexerEstoque(b, p.gasto, -1);
  if (comComanda) imprimir(b, p, 'comanda', agora);
  if (p.pago) dinheiro(b, p, 'recebeu', p.total, quem, agora);
  return p;
}

const COMANDOS = {
  ...COMANDOS_ATENDIMENTO, ...COMANDOS_CUSTOS,
  // O preço vem sempre do cardápio guardado aqui, nunca do celular.
  criarPedido: { quem: ['dono', 'atendente'], faz(b, d, u, agora) {
    const repetido = b.ler('pedidos', id(d.id));
    if (repetido) { // o celular mandou de novo porque a rede caiu: não duplica, mas também não engole uma mudança
      if (repetido.situacao === 'cancelado') throw new Aviso(`Este pedido já tinha entrado, com o número ${repetido.num}, e foi cancelado por ${repetido.canceladoPor}. Para fazer mesmo assim, mande de novo.`, 'foicancelado');
      if (repetido.marca && (repetido.marca !== marca(d) || (d.totalVisto != null && d.totalVisto !== repetido.total))) throw new Aviso(`O pedido ${repetido.num} já tinha ido para a chapa antes da sua última mudança.`, 'jaentrou');
      return repetido;
    }
    if (d.conversa && !esperaPedido(b, d)) throw new Aviso('Outra pessoa já resolveu esse pedido na conversa.', 'mudou');
    if (!Array.isArray(d.itens) || !d.itens.length) throw new Aviso('O pedido está vazio.');
    if (d.itens.length > 60) throw new Aviso('Pedido grande demais. Divida em dois.');
    const gasto = {}, adicionais = new Map(b.todos('adicionais').map(a => [a.id, a]));
    const itens = d.itens.map(i => {
      const p = achar(b, 'produtos', i.produto, 'Um lanche do pedido saiu do cardápio.');
      if (!p.ativo || acabou(p, agora)) throw new Aviso(`${p.nome} está esgotado. Tire do pedido para mandar.`, 'esgotado');
      conferirFalta(b, p, i, agora);
      const pode = ingredientes(p.descricao).slice(1).map(x => x.nome);
      const item = {
        produto: p.id, numero: p.numero, nome: p.nome, artesanal: p.artesanal, preco: p.preco,
        qtd: inteiro(i.qtd, 1, 50, 'Quantidade de 1 a 50.'),
        sem: [...new Set(i.sem ?? [])].map(s => um(s, pode, `${p.nome} não tem esse ingrediente.`)),
        mais: p.bebida ? [] : [...new Set(i.mais ?? [])].map(a => { const x = adicionais.get(a); if (!x || x.ativo === false) throw new Aviso('Um adicional do pedido saiu do cardápio.'); if (acabou(x, agora)) throw new Aviso(`O adicional ${x.nome} está esgotado. Tire do pedido para mandar.`, 'esgotado'); return { nome: x.nome, preco: x.preco }; }),
        obs: texto(i.obs, 120, 'Observação'),
      };
      const porFalta = (i.auto ?? []).filter(s => item.sem.includes(s)); if (porFalta.length) item.porFalta = porFalta; // saiu sem porque tinha acabado: ao repetir o pedido outro dia, volta completo
      for (const [k, n] of Object.entries(consumo(p, item))) gasto[k] = (gasto[k] ?? 0) + n;
      return item;
    });
    const tipo = um(d.tipo, TIPOS, 'Escolha mesa, retirada ou entrega.'), entrega = tipo === 'entrega';
    const quem = texto(d.quem, 60, 'Nome', tipo === 'mesa' ? 'Diga a mesa ou o nome do cliente.' : 'Diga o nome do cliente.');
    const taxa = entrega ? inteiro(d.taxa ?? 0, 0, 20000, 'Confira a taxa de entrega.') : 0;
    const total = somar(itens) + taxa;
    if (d.totalVisto != null && d.totalVisto !== total) throw new Aviso(`O preço mudou: agora dá ${reais(total)}. Confira e mande de novo.`, 'preco');
    const pagamento = d.pagamento ? um(d.pagamento, PAGAMENTOS, 'Escolha a forma de pagamento.') : '';
    const pago = !!d.pago; if (pago && !pagamento) throw new Aviso('Escolha a forma de pagamento.');
    const trocoPara = pagamento === 'Dinheiro' && !pago && d.trocoPara ? inteiro(d.trocoPara, total, 100000, `O troco é para quanto? Precisa ser mais que ${reais(total)}.`) : null;
    const novo = salvarPedido(b, {
      id: d.id, conversa: d.conversa ? String(d.conversa) : undefined, canal: um(d.canal ?? 'Balcão', CANAIS, 'Escolha de onde veio o pedido.'), tipo, quem, itens, gasto, taxa, total, pagamento, pago, trocoPara,
      pagoEm: pago ? agora : null, atendente: u.nome, marca: marca(d), jaImpresso: !!d.jaImpresso,
      endereco: entrega ? texto(d.endereco, 160, 'Endereço', 'Diga o endereço da entrega.') : '', telefone: tipo === 'mesa' ? '' : texto(d.telefone, 20, 'Telefone'),
    }, u.nome, agora, !d.jaImpresso); // o programa do B2 já imprime a comanda dele
    if (novo.conversa) pedidoAceito(b, novo, agora);
    return novo;
  } },

  // Porta de entrada das integrações (iFood, B2). O número do pedido lá fora garante que ele entra uma vez só.
  pedidoExterno: { quem: ['sistema'], faz(b, d, u, agora) {
    const chaveExterna = 'x-' + chave(d.canal) + '-' + chave(d.idExterno), ja = b.ler('pedidos', chaveExterna);
    if (ja) return ja;
    const gasto = {}, itens = d.itens.map(i => {
      const p = i.produto ? b.ler('produtos', i.produto) : null;
      const item = { produto: p?.id ?? null, numero: p?.numero ?? '', nome: p?.nome ?? texto(i.nome, 80, 'Item', 'Item sem nome.'), artesanal: p?.artesanal ?? false, preco: i.preco, qtd: i.qtd, sem: i.sem ?? [], mais: i.mais ?? [], obs: texto(i.obs, 200, 'Observação') };
      if (p) for (const [k, n] of Object.entries(consumo(p, item))) gasto[k] = (gasto[k] ?? 0) + n;
      return item;
    });
    return salvarPedido(b, {
      id: chaveExterna, idExterno: String(d.idExterno), canal: d.canal, tipo: d.tipo, quem: texto(d.quem, 60, 'Nome'), itens, gasto, taxa: d.taxa ?? 0, total: somar(itens) + (d.taxa ?? 0),
      pagamento: d.pagamento, pago: d.pago, pagoEm: d.pago ? agora : null, trocoPara: null, atendente: '', endereco: d.endereco ?? '', telefone: '', exemplo: !!d.exemplo,
    }, d.canal, agora);
  } },

  // "de" é a situação que a pessoa estava vendo. Se outro celular já mudou, o segundo toque não pula etapa.
  mudarSituacao: { quem: ['dono', 'atendente', 'chapa'], faz(b, d, u, agora) {
    const p = achar(b, 'pedidos', d.id, 'Pedido não encontrado.');
    if (p.situacao === d.para) return p;
    if (p.situacao !== d.de) throw new Aviso(`Outra pessoa já mexeu no pedido ${p.num}.`, 'mudou');
    if (!PASSOS[p.situacao].includes(d.para) || (d.para === 'saiu' && p.tipo !== 'entrega')) throw new Aviso('Esse passo não vale para este pedido.');
    // Marcaram como entregue por engano enquanto faltava papel, e a comanda foi pulada: ao desfazer, ela volta para a fila.
    if (['novo', 'pronto'].includes(d.para)) for (const t of b.todos('trabalhos')) if (t.pedido === p.id && t.pulou) b.gravar('trabalhos', { ...t, estado: 'aguardando', pulou: false, motivo: '', proxima: 0, em: agora });
    return etapaMudou(b, b.gravar('pedidos', { ...aoAndar(b, p, d, u.nome, agora), situacao: d.para, historico: [...p.historico, { em: agora, quem: u.nome, situacao: d.para }] }), agora);
  } },
  // Alguém abriu o WhatsApp para avisar o cliente desta etapa: os outros celulares veem e não avisam de novo.
  avisou: { quem: ['dono', 'atendente'], faz(b, d) { const p = achar(b, 'pedidos', d.id, 'Pedido não encontrado.'); return d.de !== p.situacao || p.avisado === p.situacao ? p : /* se a etapa mudou, o texto era da anterior */ b.gravar('pedidos', { ...p, avisado: p.situacao }); } },
  cancelarPedido: { quem: ['dono', 'atendente'], faz(b, d, u, agora) {
    const p = achar(b, 'pedidos', d.id, 'Pedido não encontrado.');
    if (p.situacao === 'cancelado') return p;
    if (p.situacao === 'entregue' && u.funcao !== 'dono') throw new Aviso('Pedido já entregue. Só o dono cancela.');
    const motivo = texto(d.motivo, 80, 'Motivo', 'Diga o motivo do cancelamento.');
    // Lanche que já saiu da chapa gastou ingrediente: só devolve ao estoque se ainda não estava pronto.
    if (p.situacao === 'novo') mexerEstoque(b, p.gasto, +1);
    // Se a comanda ainda não foi para o papel, tira da fila; se já foi (ou se há dúvida), avisa a chapa com um aviso de cancelado.
    const papeis = b.todos('trabalhos').filter(t => t.pedido === p.id), jaFoi = p.jaImpresso || papeis.some(t => !['aguardando', 'desistiu'].includes(t.estado));
    papeis.filter(t => DUVIDOSOS.includes(t.estado)).forEach(t => b.gravar('trabalhos', { ...t, estado: 'desistiu', motivo: 'Pedido cancelado' }));
    devolver(b, p, u.nome, agora);
    const novo = b.gravar('pedidos', { ...p, situacao: 'cancelado', motivo, canceladoEm: agora, canceladoPor: u.nome, estava: p.situacao, historico: [...p.historico, { em: agora, quem: u.nome, situacao: 'cancelado' }] });
    if (jaFoi && ['novo', 'pronto'].includes(p.situacao)) imprimir(b, novo, 'cancelamento', agora);
    return etapaMudou(b, novo, agora);
  } },
  ...COMANDOS_DE_DINHEIRO, // receber, desfazer, conta da mesa, bairros e motoboys: ver dinheiro.js
  reimprimir: { quem: ['dono', 'atendente', 'chapa'], faz(b, d, u, agora) {
    const p = achar(b, 'pedidos', d.id, 'Pedido não encontrado.');
    if (b.todos('trabalhos').some(t => t.pedido === p.id && ['aguardando', 'enviando'].includes(t.estado))) throw new Aviso('A comanda desse pedido já está na fila da impressora.');
    imprimir(b, p, p.situacao === 'cancelado' ? 'cancelamento' : 'reimpressao', agora);
  } },

  // Impressão que ficou na dúvida (faltou luz no meio, por exemplo): quem olha o papel é que decide.
  resolverImpressao: { quem: ['dono', 'atendente', 'chapa'], faz(b, d, u, agora) {
    const t = achar(b, 'trabalhos', d.id, 'Impressão não encontrada.');
    if (!DUVIDOSOS.includes(t.estado)) throw new Aviso('Essa impressão já foi resolvida.', 'mudou');
    if (d.acao === 'imprimir' && t.tipo !== 'cancelamento' && t.pedido && b.ler('pedidos', t.pedido)?.situacao === 'cancelado') throw new Aviso('Esse pedido foi cancelado. Não precisa de comanda.', 'mudou');
    if (d.acao === 'imprimir') return b.gravar('trabalhos', { ...t, estado: 'aguardando', tipo: t.estado === 'conferir' && t.tipo === 'comanda' ? 'reimpressao' : t.tipo, proxima: 0, tentativas: 0, motivo: '', em: agora });
    if (d.acao === 'saiu' && t.estado === 'conferir') return b.gravar('trabalhos', { ...t, estado: 'feito', motivo: '' });
    if (d.acao === 'desistir') return b.gravar('trabalhos', { ...t, estado: 'desistiu', motivo: 'Tirado da fila por ' + u.nome });
    throw new Aviso('Escolha o que fazer com a impressão.');
  } },
  testarImpressora: { quem: ['dono'], faz(b, d, u, agora) { imprimir(b, null, 'teste', agora); } },
  configurarImpressora: { quem: ['dono'], faz(b, d) {
    const loja = b.ler('config', 'loja'), i = { ...loja.impressora };
    if (d.nome !== undefined) { i.nome = texto(d.nome, 200, 'Impressora'); i.testada = false; }
    if (d.modo !== undefined) { um(d.modo, Object.keys(MODOS), 'Modo desconhecido.'); i.modo = d.modo; i.colunas = MODOS[d.modo].colunas; i.testada = false; }
    if (d.acentos !== undefined) i.acentos = !!d.acentos;
    if (d.vias !== undefined) i.vias = inteiro(d.vias, 1, 3, 'De 1 a 3 vias.');
    if (d.testada !== undefined) i.testada = !!d.testada;
    return b.gravar('config', { ...loja, impressora: i });
  } },

  lancarGasto: { quem: ['dono'], faz(b, d, u, agora) {
    const ja = b.ler('gastos', id(d.id)); // mandou de novo porque a rede caiu: não lança em dobro, nem troca um gasto por outro
    if (ja && (ja.oque !== texto(d.oque, 60, 'Gasto') || ja.valor !== d.valor || ja.gaveta !== !!d.gaveta)) throw new Aviso(`O gasto anterior já tinha entrado: ${ja.oque}, ${reais(ja.valor)}. Confira a lista e toque de novo para lançar este.`, 'jaentrou');
    if (ja) return ja;
    return b.gravar('gastos', { id: d.id, em: agora, dia: diaDeTrabalho(agora), oque: texto(d.oque, 60, 'Gasto', 'Diga com o que gastou.'), valor: inteiro(d.valor, 1, 10_000_000, 'Confira o valor do gasto.'), gaveta: !!d.gaveta, quem: u.nome });
  } },
  // Conferência do dinheiro: troco que começou na gaveta e o que foi contado no fim.
  conferirGaveta: { quem: ['dono'], faz(b, d) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d.dia ?? '')) throw new Aviso('Dia inválido.');
    const c = { id: d.dia, troco: 0, contado: null, ...b.ler('caixas', d.dia) };
    if (d.troco !== undefined) c.troco = inteiro(d.troco ?? 0, 0, 10_000_000, 'Confira o troco inicial.');
    if (d.contado !== undefined) c.contado = d.contado === null ? null : inteiro(d.contado, 0, 10_000_000, 'Confira o valor contado.');
    return b.gravar('caixas', c);
  } },
  apagarGasto: { quem: ['dono'], faz(b, d) { b.apagar('gastos', String(d.id)); } },

  marcarEsgotado: { quem: ['dono', 'atendente', 'chapa'], faz(b, d, u, agora) {
    const c = d.adicional ? 'adicionais' : 'produtos', x = achar(b, c, d.id, 'Item não encontrado.'), falta = d.esgotado || acabou(x, agora) ? [] : porqueEsgotado(b, x, d.adicional, agora);
    if (falta.length) throw new Aviso(`${x.nome} está esgotado porque acabou ${falta.join(', ')}. Se já tem de novo, vá em Fila, "Acabou algo?", e toque em Voltou.`);
    return b.gravar(c, { ...achar(b, c, d.id, 'Item não encontrado.'), esgotado: d.esgotado ? diaDeTrabalho(agora) : '' });
  } },
  // Item novo traz um id do celular em "novo": tocar duas vezes em Salvar não cria dois.
  salvarProduto: { quem: ['dono'], faz(b, d) {
    const todos = b.todos('produtos'), velho = d.id ? achar(b, 'produtos', d.id, 'Lanche não encontrado.') : b.ler('produtos', 'n-' + id(d.novo));
    const categoria = um(d.categoria, [...new Set(todos.map(p => p.categoria))], 'Escolha a categoria.');
    return b.gravar('produtos', {
      esgotado: '', ordem: Math.max(...todos.map(p => p.ordem)) + 1, ...velho,
      id: velho?.id ?? 'n-' + d.novo,
      categoria, artesanal: /artesanal/i.test(categoria), bebida: /bebida/i.test(categoria),
      numero: texto(d.numero, 4, 'Número'), nome: texto(d.nome, 60, 'Nome', 'Diga o nome.'), descricao: texto(d.descricao, 300, 'Ingredientes'),
      preco: inteiro(d.preco, 1, 1_000_000, 'Confira o preço.'), ativo: d.ativo !== false,
    });
  } },
  salvarAdicional: { quem: ['dono'], faz(b, d) {
    const todos = b.todos('adicionais'), velho = d.id ? achar(b, 'adicionais', d.id, 'Adicional não encontrado.') : b.ler('adicionais', 'n-' + id(d.novo));
    const nome = texto(d.nome, 40, 'Nome', 'Diga o nome.');
    if (todos.some(a => a.id !== velho?.id && chave(a.nome) === chave(nome))) throw new Aviso('Já existe um adicional com esse nome.');
    return b.gravar('adicionais', { esgotado: '', ordem: Math.max(0, ...todos.map(a => a.ordem)) + 1, ...velho, id: velho?.id ?? 'n-' + d.novo, nome, preco: inteiro(d.preco, 1, 1_000_000, 'Confira o preço.'), ativo: d.ativo !== false });
  } },
  salvarEstoque: { quem: ['dono'], faz(b, d) {
    const item = itensDeEstoque(b.todos('produtos'), b.todos('adicionais')).find(i => i.id === d.id);
    if (!item) throw new Aviso('Item não encontrado.');
    const n = { min: null, qtd: null, ...b.ler('estoque', d.id), ...item };
    for (const k of ['qtd', 'min']) if (d[k] !== undefined) n[k] = d[k] === null ? null : inteiro(d[k], 0, 1_000_000, 'Use um número inteiro.');
    return b.gravar('estoque', n);
  } },
};
const somar = itens => itens.reduce((s, i) => s + i.qtd * (i.preco + i.mais.reduce((a, m) => a + m.preco, 0)), 0);

Object.assign(COMANDOS, COZINHA);
export function executar(b, usuario, comando, dados = {}, agora = Date.now()) {
  const c = Object.hasOwn(COMANDOS, comando) ? COMANDOS[comando] : null;
  if (!c) throw new Aviso('Comando desconhecido.');
  if (!c.quem.includes(usuario?.funcao)) throw new Aviso('Sua função não permite isso.', 'permissao');
  return b.transacao(() => c.faz(b, dados ?? {}, usuario, agora));
}

// O que cada pessoa enxerga. A chapa não recebe endereço, telefone, valores nem pagamento; atendente não recebe gastos nem estoque.
export function visao(b, u, agora = Date.now()) {
  const dono = u.funcao === 'dono', chapa = u.funcao === 'chapa', dia = diaDeTrabalho(agora);
  const recebidoHoje = p => p.pagoEm > agora - 25 * H && diaDeTrabalho(p.pagoEm) === dia; // fiado de outro dia: fica à vista para poder desfazer
  const semPreco = ({ preco, ...x }) => x, vende = x => { const y = { ...x, esgotado: acabou(x, agora) }; return chapa ? semPreco(y) : y; };
  const pedidos = b.todos('pedidos').filter(p => p.dia === dia || ABERTOS.includes(p.situacao) || (!chapa && p.situacao !== 'cancelado' && (!p.pago || recebidoHoje(p)))).sort((a, c) => a.em - c.em)
    .map(({ gasto, historico, marca, ...p }) => chapa ? { ...semDinheiro(p), conversa: undefined, endereco: '', telefone: '', total: null, taxa: 0, trocoPara: null, pagamento: '', pago: null, itens: p.itens.map(i => ({ ...semPreco(i), mais: i.mais.map(semPreco) })) } : p);
  const loja = b.ler('config', 'loja');
  const v = {
    agora, dia, loja: { nome: loja.nome }, usuario: u, pedidos, ...cadastros(b, chapa),
    produtos: b.todos('produtos').filter(p => p.ativo || dono).sort((a, c) => a.ordem - c.ordem).map(vende),
    adicionais: b.todos('adicionais').filter(a => a.ativo !== false || dono).sort((a, c) => a.ordem - c.ordem).map(vende),
    impressao: {
      escolhida: !!loja.impressora.nome,
      fila: b.todos('trabalhos').filter(t => ['aguardando', 'enviando', 'no_windows', 'conferir'].includes(t.estado)).sort((a, c) => a.n - c.n),
    },
  };
  if (!chapa) v.conversas = verConversas(b);
  if (dono) Object.assign(v, {
    atendimento: configAtendimento(b), costuma: costumaSair(b, agora), perdas: perdasDoDia(b, dia),
    produtos: v.produtos.map(p => { const c = custoDoLanche(b, p); return { ...p, custo: c.custo, faltaCusto: c.falta.length }; }),
    impressora: loja.impressora,
    gastos: b.todos('gastos').filter(g => g.dia === dia), estoque: listaDeEstoque(b, agora),
  });
  return visaoCozinha(b, v, agora);
}

// Atalhos para anotar mais rápido: o que mais sai e o último pedido de cada cliente. Olha 30 dias, e só o que a faxina ainda não apagou.
export function atalhos(b, u, agora = Date.now()) {
  if (!['dono', 'atendente'].includes(u?.funcao)) throw new Aviso('Só quem atende vê os clientes.', 'permissao');
  const L = b.todos('pedidos').filter(p => p.situacao !== 'cancelado' && p.em > agora - 30 * 24 * H).sort((a, c) => c.em - a.em), saiu = {}, clientes = new Map();
  for (const p of L) for (const i of p.itens) if (i.produto) saiu[i.produto] = (saiu[i.produto] ?? 0) + i.qtd;
  const adicional = new Map(b.todos('adicionais').map(a => [a.nome, a.id]));
  for (const p of L) {
    if (p.tipo === 'mesa' || p.idExterno || !p.quem) continue; // mesa não é cliente; iFood repete pelo iFood
    const quem = numeroZap(p.telefone) || chave(p.quem + ' ' + p.endereco); if (clientes.has(quem)) continue;
    clientes.set(quem, { id: p.id, em: p.em, dia: p.dia, quem: p.quem, tipo: p.tipo, canal: p.canal, telefone: p.telefone, endereco: p.endereco, taxa: p.taxa,
      itens: p.itens.map(i => ({ produto: i.produto, nome: i.nome, qtd: i.qtd, sem: i.sem.filter(s => !i.porFalta?.includes(s)), mais: i.mais.map(a => adicional.get(a.nome)).filter(Boolean), sumiu: i.mais.map(a => a.nome).filter(n => !adicional.has(n)), obs: i.obs })) });
    if (clientes.size >= 200) break;
  }
  return { mais: L.length < 5 ? [] : Object.entries(saiu).sort((a, c) => c[1] - a[1]).slice(0, 12).map(([id]) => id), clientes: [...clientes.values()] };
}

function listaDeEstoque(b, agora) {
  const saiu = {}, costuma = costumaSair(b, agora).media;
  for (const p of b.todos('pedidos')) if (p.em > agora - 24 * H && p.situacao !== 'cancelado') for (const [k, n] of Object.entries(p.gasto)) saiu[k] = (saiu[k] ?? 0) + n;
  return itensDeEstoque(b.todos('produtos').filter(p => p.ativo), b.todos('adicionais').filter(a => a.ativo !== false)).map(i => {
    const e = b.ler('estoque', i.id);
    return { ...i, qtd: e?.qtd ?? null, min: e?.min ?? null, paguei: e?.paguei ?? null, rende: e?.rende ?? null, costuma: costuma[i.id] ?? 0, saiu: saiu[i.id] ?? 0, falta: e?.qtd != null && e.qtd <= (e.min ?? 0) };
  }).sort((a, c) => c.saiu - a.saiu || a.nome.localeCompare(c.nome, 'pt-BR'));
}

const somaPor = (lista, chaveDe, valorDe) => {
  const g = {}; for (const x of lista) g[chaveDe(x)] = (g[chaveDe(x)] ?? 0) + valorDe(x);
  return Object.entries(g).sort((a, c) => c[1] - a[1]);
};
export function caixa(b, u, dia) {
  if (u?.funcao !== 'dono') throw new Aviso('Só o dono vê o caixa.', 'permissao');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dia)) throw new Aviso('Dia inválido.');
  const L = b.todos('pedidos').filter(p => p.dia === dia), vale = L.filter(p => p.situacao !== 'cancelado'), gastos = b.todos('gastos').filter(g => g.dia === dia).sort((a, c) => a.em - c.em);
  const vendas = vale.reduce((s, p) => s + p.total, 0), gasto = gastos.reduce((s, g) => s + g.valor, 0);
  const g = { troco: 0, contado: null, ...b.ler('caixas', dia) };
  // A gaveta conta o dinheiro no dia em que ele entrou ou saiu, mesmo que o pedido seja de outro dia.
  const livro = b.todos('dinheiro').filter(x => x.dia === dia && x.forma === 'Dinheiro'), soma = l => l.reduce((s, x) => s + x.valor, 0);
  const deHoje = new Set(L.map(p => p.id));
  const doMotoboy = x => ['levou', 'trouxe'].includes(x.tipo);
  g.comMotoboy = -soma(livro.filter(doMotoboy)); g.devolvido = -soma(livro.filter(x => x.tipo === 'devolveu')); g.entrou = soma(livro) + g.devolvido + g.comMotoboy;
  g.deOutroDia = soma(livro.filter(x => x.tipo !== 'devolveu' && !doMotoboy(x) && !deHoje.has(x.pedido)));
  g.saiu = gastos.filter(x => x.gaveta).reduce((s, x) => s + x.valor, 0);
  g.esperado = g.troco + g.entrou - g.devolvido - g.saiu - g.comMotoboy; g.diferenca = g.contado == null ? null : g.contado - g.esperado;
  return {
    gaveta: g,
    dia, vendas, gasto, sobra: vendas - gasto, pedidos: vale.length, gastos,
    // Quem cancelou, quanto valia e se já tinha sido pago: aparece no dia do cancelamento.
    cancelados: b.todos('pedidos').filter(p => p.canceladoEm && diaDeTrabalho(p.canceladoEm) === dia).sort((a, c) => a.canceladoEm - c.canceladoEm)
      .map(p => ({ id: p.id, num: p.num, dia: p.dia, quem: p.quem, total: p.total, motivo: p.motivo, por: p.canceladoPor, em: p.canceladoEm, estava: p.estava, pago: listar(porForma(p).map(x => x[0])), recebido: recebido(p) })),
    aReceber: vale.reduce((s, p) => s + falta(p), 0),
    porCanal: somaPor(vale, p => p.canal, p => p.total), porPagamento: somaPor(vale.flatMap(porForma), x => x[0], x => x[1]), motoboys: acertos(b.todos('pedidos'), dia),
    maisVendidos: somaPor(vale.flatMap(p => p.itens), i => (i.artesanal ? 'Artesanal ' : '') + [i.numero, i.nome].filter(Boolean).join(' '), i => i.qtd).slice(0, 8),
    dias: [...new Set([...b.todos('pedidos'), ...b.todos('gastos'), ...b.todos('dinheiro')].map(p => p.dia).concat(dia))].sort().reverse().slice(0, 60),
  };
}

// Dados de cliente ficam só enquanto servem: endereço e telefone somem depois de 7 dias; nome e observação, depois de 30, se não há nada a receber.
export function faxina(b, agora = Date.now()) {
  b.transacao(() => {
    faxinaConversas(b, agora);
    for (const p of b.todos('pedidos')) {
      let n = p;
      if (p.em < agora - 7 * 24 * H && (p.endereco || p.telefone || p.marca)) n = { ...n, endereco: '', telefone: '', marca: '' };
      if (p.em < agora - 30 * 24 * H && !ABERTOS.includes(p.situacao) && (p.pago || p.situacao === 'cancelado') && (p.quem || p.itens.some(i => i.obs))) n = { ...n, quem: '', itens: p.itens.map(i => ({ ...i, obs: '' })) };
      if (n !== p) b.gravar('pedidos', n);
    }
    for (const t of b.todos('trabalhos')) if (t.em < agora - 7 * 24 * H && ['feito', 'desistiu'].includes(t.estado)) b.apagar('trabalhos', t.id);
    for (const p of b.todos('perdas')) if (p.em < agora - 400 * 24 * H) b.apagar('perdas', p.id);
    limparRecebimentos(b, agora);
    faxinaCozinha(b, agora);
  });
}
