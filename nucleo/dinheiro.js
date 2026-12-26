// Regras de receber: conta da mesa, pagamento em partes, bairros, motoboys e o resumo do dia.
import { Aviso, diaDeTrabalho, diaBr, reais, semAcento, chave } from './util.js';
import { texto, inteiro, um, achar, id, proximo } from './campos.js';
import { TIPOS_DE_CHAVE, limparChave, paraPix } from './pix.js';

export const PAGAMENTOS = ['Pix', 'Dinheiro', 'Cartão', 'Vale-refeição'];
const soma = (L, f) => L.reduce((s, x) => s + f(x), 0), CEDO = 'Outra pessoa já mexeu nesta conta.';

// ---------- quanto entrou e quanto falta ----------
// O pedido guarda "partes" (uma por recebimento). Pedido antigo ou pago na hora só tem "pago" e "pagamento", e continua valendo.
export const partesDe = p => p.partes?.length ? p.partes : p.pago ? [{ forma: p.pagamento, valor: p.total, em: p.pagoEm ?? p.em }] : [];
export const recebido = p => p.pago ? p.total : soma(p.partes ?? [], x => x.valor);
export const falta = p => p.situacao === 'cancelado' ? 0 : p.total - recebido(p);
export function porForma(p) { const g = {}; for (const x of partesDe(p)) g[x.forma] = (g[x.forma] ?? 0) + x.valor; return Object.entries(g); }
export const listar = L => L.length < 2 ? L.join('') : L.slice(0, -1).join(', ') + ' e ' + L.at(-1);
const formas = p => listar(porForma(p).map(x => x[0]));

// Quanto a próxima pessoa paga: quem paga primeiro fica com o centavo que sobra, e a última fecha a conta certinho.
export const parteDe = (valor, pessoas) => Math.ceil(valor / Math.max(1, pessoas));
// Notas que o cliente costuma dar para pagar este valor.
export const notas = v => [...new Set([1000, 2000, 5000, 10000, 20000].map(n => Math.ceil(v / n) * n))].filter(n => n > v).sort((a, b) => a - b).slice(0, 4);

// ---------- conta da mesa ----------
export const chaveMesa = s => semAcento(s ?? '').toLowerCase().replace(/\s+/g, '');
// Junta os pedidos sem pagar da mesma mesa e do mesmo dia: a "Mesa 5" de ontem não é a de hoje.
export function contas(pedidos) {
  const g = new Map();
  for (const p of [...pedidos].sort((a, b) => a.em - b.em)) {
    if (p.tipo !== 'mesa' || !chaveMesa(p.quem) || falta(p) <= 0) continue;
    const q = p.dia + ' ' + chaveMesa(p.quem);
    g.has(q) ? g.get(q).pedidos.push(p) : g.set(q, { id: q, dia: p.dia, chave: chaveMesa(p.quem), nome: p.quem, pedidos: [p] });
  }
  return [...g.values()].map(c => ({ ...c, falta: soma(c.pedidos, falta) }));
}

// ---------- livro do dinheiro: cada entrada, devolução ou troco vale no dia em que aconteceu ----------
export function lancar(b, p, tipo, forma, valor, quem, agora, dia = diaDeTrabalho(agora)) {
  const n = proximo(b, 'dinheiro');
  b.gravar('dinheiro', { id: 'd' + n, em: agora, dia, pedido: p.id, num: p.num, tipo, forma, valor, quem });
}
export const devolver = (b, p, quem, agora) => { for (const [forma, valor] of porForma(p)) lancar(b, p, 'devolveu', forma, -valor, quem, agora); };

// Troco que o motoboy levou da gaveta: sai do livro quando ele sai e volta quando ele devolve.
const trocoSai = (b, p, quem, agora, dia) => { if (p.trocoLevado) lancar(b, p, 'levou', 'Dinheiro', -p.trocoLevado, quem, agora, dia); return { ...p, trocoFora: p.trocoLevado }; };
const trocoVolta = (b, p, quem, agora, dia) => { if (p.trocoFora) lancar(b, p, 'trouxe', 'Dinheiro', p.trocoFora, quem, agora, dia); return { ...p, trocoFora: 0 }; };

// Põe o valor nos pedidos, do mais antigo para o mais novo. Cada pedido fica quitado quando não falta nada.
function aplicar(b, pedidos, forma, valor, rec, quem, agora) {
  for (const p of [...pedidos].sort((a, c) => a.em - c.em)) {
    const f = falta(p), v = Math.min(valor, f); if (v <= 0) continue; valor -= v;
    let n = { ...p, partes: [...(p.partes ?? []), { rec, forma, valor: v, em: agora, quem }] };
    if (v === f) { n = { ...n, pago: true, pagoEm: agora, recebidoPor: quem }; n.pagamento = formas(n); if (forma === 'Dinheiro') n = trocoVolta(b, n, quem, agora); }
    lancar(b, p, 'recebeu', forma, v, quem, agora); b.gravar('pedidos', n);
  }
}
// O celular manda um "id" em cada recebimento: se a rede caiu e ele mandou de novo, não entra em dobro.
function jaVeio(b, d, igual) {
  const r = b.ler('recebimentos', id(d.id)); if (!r) return null;
  if (r.igual !== igual) throw new Aviso(`O recebimento anterior já tinha entrado: ${reais(r.valor)} em ${r.forma}. Confira o que falta.`, 'jaentrou');
  return r;
}
const semRepetir = (L, erro) => { if (!Array.isArray(L) || !L.length || L.length > 60) throw new Aviso(erro); return [...new Set(L.map(String))].sort(); };

// ---------- motoboy ----------
function comMotoboy(b, p, qual, quem, agora, saiuEm = agora) {
  const m = achar(b, 'motoboys', qual, 'Esse motoboy saiu do cadastro.'), f = falta(p);
  const trocoLevado = p.pagamento === 'Dinheiro' && f > 0 && p.trocoPara > f ? p.trocoPara - f : 0;
  return trocoSai(b, { ...p, motoboy: { id: m.id, nome: m.nome }, saiuEm, trocoLevado, acertado: null }, quem, agora, diaDeTrabalho(saiuEm));
}
const semMotoboy = (b, p, quem, agora) => p.motoboy ? { ...trocoVolta(b, p, quem, agora, diaDeTrabalho(p.saiuEm)), motoboy: null, saiuEm: null, trocoLevado: 0, acertado: null } : p;
// Chamado quando o pedido muda de etapa: ao sair, anota quem levou; se voltou para trás, ninguém levou.
export const aoAndar = (b, p, d, quem, agora) => d.para === 'saiu' && p.situacao === 'pronto' && d.motoboy ? comMotoboy(b, p, d.motoboy, quem, agora) : ['novo', 'pronto'].includes(d.para) ? semMotoboy(b, p, quem, agora) : p;

// O que o motoboy tem na mão de um pedido: o que o cliente pagou em dinheiro e ainda não entrou, mais o troco que ele levou.
const naMao = p => p.acertado ? { dinheiro: 0, troco: 0 } : { dinheiro: p.pagamento === 'Dinheiro' ? falta(p) : 0, troco: p.trocoFora ?? 0 };
export function acertos(pedidos, dia) {
  const g = new Map();
  for (const p of [...pedidos].sort((a, b) => (a.saiuEm ?? 0) - (b.saiuEm ?? 0))) {
    if (!p.motoboy) continue;
    const { dinheiro, troco } = naMao(p), saiu = diaDeTrabalho(p.saiuEm), hoje = saiu === dia, cancelado = p.situacao === 'cancelado';
    if (!hoje && !(saiu < dia && dinheiro + troco)) continue; // de outro dia, só o que ficou sem devolver
    if (!g.has(p.motoboy.id)) g.set(p.motoboy.id, { ...p.motoboy, entregas: 0, taxas: 0, dinheiro: 0, troco: 0, devolver: 0, acertadas: 0, pendentes: [] });
    const m = g.get(p.motoboy.id); m.nome = p.motoboy.nome;
    if (hoje && !cancelado) { m.entregas++; m.taxas += p.taxa; if (p.acertado) m.acertadas++; }
    if (p.acertado || (cancelado && !troco)) continue;
    m.dinheiro += dinheiro; m.troco += troco; m.devolver += dinheiro + troco;
    m.pendentes.push({ id: p.id, num: p.num, quem: p.quem, dia: p.dia, dinheiro, troco, naRua: p.situacao === 'saiu', cancelado, falta: dinheiro ? 0 : falta(p), vai: p.pagamento });
  }
  return [...g.values()].sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

const quemAtende = ['dono', 'atendente'], naoAchei = 'Pedido não encontrado.';
export const COMANDOS_DE_DINHEIRO = {
  // Recebe tudo o que falta de um pedido, numa forma só.
  receber: { quem: quemAtende, faz(b, d, u, agora) {
    const p = achar(b, 'pedidos', d.id, naoAchei), forma = um(d.pagamento, PAGAMENTOS, 'Escolha a forma de pagamento.');
    if (p.situacao === 'cancelado') throw new Aviso('Esse pedido foi cancelado.');
    if (p.pago) throw new Aviso(`O pedido ${p.num} já foi recebido (${p.pagamento}).`, 'mudou');
    aplicar(b, [p], forma, falta(p), undefined, u.nome, agora); return b.ler('pedidos', p.id);
  } },
  // Recebe uma parte, ou tudo, de um pedido ou da conta de uma mesa. "falta" é o que a pessoa via na tela.
  receberConta: { quem: quemAtende, faz(b, d, u, agora) {
    const ids = semRepetir(d.pedidos, 'Escolha o que vai receber.'), igual = JSON.stringify([ids, d.forma, d.valor]), ja = jaVeio(b, d, igual); if (ja) return ja;
    const L = ids.map(i => achar(b, 'pedidos', i, naoAchei)), forma = um(d.forma, PAGAMENTOS, 'Escolha a forma de pagamento.');
    const fora = L.find(p => p.situacao === 'cancelado'); if (fora) throw new Aviso(`O pedido ${fora.num} foi cancelado.`, 'mudou');
    if (L.length > 1 && L.some(p => p.tipo !== 'mesa' || p.dia !== L[0].dia || chaveMesa(p.quem) !== chaveMesa(L[0].quem))) throw new Aviso('Só dá para juntar pedidos da mesma mesa.');
    const f = soma(L, falta);
    if (!f) throw new Aviso(L.length > 1 ? 'Esta conta já foi recebida.' : `O pedido ${L[0].num} já foi recebido (${L[0].pagamento}).`, 'mudou');
    if (d.falta !== f) throw new Aviso(`${CEDO} Agora faltam ${reais(f)}.`, 'mudou');
    aplicar(b, L, forma, inteiro(d.valor, 1, f, `O valor precisa ser de até ${reais(f)}.`), d.id, u.nome, agora);
    return b.gravar('recebimentos', { id: d.id, em: agora, igual, forma, valor: d.valor });
  } },
  desfazerRecebimento: { quem: ['dono'], faz(b, d, u, agora) {
    const p = achar(b, 'pedidos', d.id, naoAchei), L = partesDe(p);
    if (!L.length || (p.idExterno && !p.partes?.length) || p.situacao === 'cancelado') throw new Aviso('Esse recebimento não pode ser desfeito aqui.');
    for (const x of L) lancar(b, p, 'desfez', x.forma, -x.valor, u.nome, agora, diaDeTrabalho(x.em)); // foi engano: corrige o dia em que foi lançado
    let n = { ...p, pago: false, pagoEm: null, recebidoPor: null, partes: [], pagamento: PAGAMENTOS.includes(p.pagamento) ? p.pagamento : '' };
    if (p.motoboy && !p.acertado && p.trocoLevado && !p.trocoFora) n = trocoSai(b, n, u.nome, agora, diaDeTrabalho(L.at(-1).em)); // o motoboy ainda está com o troco
    return b.gravar('pedidos', n);
  } },

  // Esqueceu de dizer quem levou, ou disse errado. Vazio: ninguém.
  trocarMotoboy: { quem: quemAtende, faz(b, d, u, agora) {
    const p = achar(b, 'pedidos', d.id, naoAchei); if ((p.motoboy?.id ?? '') === (d.motoboy ?? '')) return p;
    if (p.tipo !== 'entrega' || !['saiu', 'entregue'].includes(p.situacao)) throw new Aviso('Esse pedido ainda não saiu para entrega.');
    if (p.acertado) throw new Aviso(`Essa entrega já foi acertada com ${p.motoboy.nome}.`);
    const n = semMotoboy(b, p, u.nome, agora), saiuEm = p.historico.findLast(h => h.situacao === 'saiu')?.em ?? agora;
    return b.gravar('pedidos', d.motoboy ? comMotoboy(b, n, d.motoboy, u.nome, agora, saiuEm) : n);
  } },
  // O motoboy voltou e devolveu o dinheiro. O que os clientes pagaram entra na gaveta, e os pedidos que estavam na rua ficam entregues.
  acertarMotoboy: { quem: quemAtende, faz(b, d, u, agora) {
    const ids = semRepetir(d.pedidos, 'Escolha as entregas do acerto.'), igual = JSON.stringify(['acerto', d.motoboy, ids, d.valor]), ja = jaVeio(b, d, igual); if (ja) return ja;
    const L = ids.map(i => achar(b, 'pedidos', i, naoAchei));
    if (L.some(p => !p.motoboy || p.motoboy.id !== d.motoboy || p.acertado)) throw new Aviso('Outra pessoa já mexeu neste acerto. Confira de novo.', 'mudou');
    const total = soma(L, p => { const x = naMao(p); return x.dinheiro + x.troco; });
    if (d.valor !== total) throw new Aviso(`O valor mudou: agora são ${reais(total)}. Confira e toque de novo.`, 'mudou');
    for (const { id: qual } of L) {
      let p = b.ler('pedidos', qual); const { dinheiro } = naMao(p); if (dinheiro) { aplicar(b, [p], 'Dinheiro', dinheiro, d.id, u.nome, agora); p = b.ler('pedidos', qual); }
      p = { ...trocoVolta(b, p, u.nome, agora), acertado: { em: agora, quem: u.nome } };
      if (p.situacao === 'saiu') p = { ...p, situacao: 'entregue', historico: [...p.historico, { em: agora, quem: u.nome, situacao: 'entregue' }] };
      b.gravar('pedidos', p);
    }
    return b.gravar('recebimentos', { id: d.id, em: agora, igual, forma: 'Dinheiro', valor: total });
  } },

  // ---------- cadastros do dono ----------
  salvarPix: { quem: ['dono'], faz(b, d) {
    if (!texto(d.chave, 100, 'Chave')) return b.gravar('config', { id: 'pix', tipo: '', chave: '', nome: '', cidade: '' }); // sem chave: volta a receber Pix sem QR
    const tipo = um(d.tipo, Object.keys(TIPOS_DE_CHAVE), 'Escolha o tipo da chave.'), chavePix = limparChave(tipo, d.chave);
    if (!chavePix) throw new Aviso(`Confira a chave: não parece ${{ telefone: 'um celular com DDD', cpf: 'um CPF', cnpj: 'um CNPJ', email: 'um e-mail', aleatoria: 'uma chave aleatória' }[tipo]}.`);
    const nome = paraPix(d.nome, 25), cidade = paraPix(d.cidade, 15);
    if (!nome) throw new Aviso('Diga o nome de quem recebe, como está no banco.'); if (!cidade) throw new Aviso('Diga a cidade.');
    return b.gravar('config', { id: 'pix', tipo, chave: chavePix, nome, cidade });
  } },
  salvarBairro: { quem: ['dono'], faz: (b, d) => salvarNome(b, 'bairros', d, 'bairro', { taxa: inteiro(d.taxa, 0, 20000, 'Confira a taxa.') }) },
  apagarBairro: { quem: ['dono'], faz(b, d) { b.apagar('bairros', String(d.id)); } },
  salvarMotoboy: { quem: ['dono'], faz: (b, d) => salvarNome(b, 'motoboys', d, 'motoboy', {}) },
  apagarMotoboy: { quem: ['dono'], faz(b, d) { b.apagar('motoboys', String(d.id)); } }, // as entregas dele guardam o nome
};
function salvarNome(b, colecao, d, oque, mais) { // novo traz um id do celular em "novo": tocar duas vezes não cria dois
  const qual = d.id ? achar(b, colecao, d.id, `Esse ${oque} saiu do cadastro.`).id : 'n-' + id(d.novo), nome = texto(d.nome, 40, 'Nome', 'Diga o nome.');
  if (b.todos(colecao).some(x => x.id !== qual && chave(x.nome) === chave(nome))) throw new Aviso(`Já existe um ${oque} com esse nome.`);
  return b.gravar(colecao, { id: qual, nome, ...mais });
}
const emOrdem = L => L.sort((a, c) => a.nome.localeCompare(c.nome, 'pt-BR', { numeric: true }));
// O que a tela precisa. A chapa só recebe o nome dos motoboys, para dizer quem levou.
export function cadastros(b, chapa) {
  const motoboys = emOrdem(b.todos('motoboys')); if (chapa) return { motoboys };
  const x = b.ler('config', 'pix'); return { motoboys, bairros: emOrdem(b.todos('bairros')), pix: x?.chave ? x : null };
}
export const semDinheiro = ({ partes, trocoLevado, trocoFora, acertado, saiuEm, ...p }) => p; // para a chapa
export function limparRecebimentos(b, agora) { for (const r of b.todos('recebimentos')) if (r.em < agora - 7 * 864e5) b.apagar('recebimentos', r.id); }

// ---------- resumo do dia ----------
// Recebe o que a função caixa() devolve. Texto curto, para o dono mandar no WhatsApp.
export function resumoDoDia(cx, loja) {
  const g = cx.gaveta, fora = soma(cx.motoboys ?? [], m => m.devolver);
  return [`*${loja}, ${diaBr(cx.dia)}*`, `Vendas: ${reais(cx.vendas)} em ${cx.pedidos} ${cx.pedidos === 1 ? 'pedido' : 'pedidos'}`, ...cx.porPagamento.map(([n, v]) => `- ${n}: ${reais(v)}`),
    ...(cx.aReceber ? [`- A receber: ${reais(cx.aReceber)}`] : []), `Gastos: ${reais(cx.gasto)}`, `Sobra: ${reais(cx.sobra)}`,
    `Gaveta: ${g.diferenca == null ? 'ainda não contada' : g.diferenca === 0 ? 'bateu certinho' : (g.diferenca > 0 ? 'sobraram ' : 'faltaram ') + reais(Math.abs(g.diferenca))}`,
    ...(fora ? [`Com motoboy, sem acertar: ${reais(fora)}`] : []), ...(cx.cancelados.length ? [`Cancelados: ${cx.cancelados.length}, ${reais(soma(cx.cancelados, p => p.total))}`] : []),
    ...(cx.maisVendidos.length ? ['Mais vendidos:', ...cx.maisVendidos.slice(0, 5).map(([n, q]) => `- ${q}x ${n.replace(/^(Artesanal )?\d+ /, '$1')}`) /* sem o número do cardápio: "6 X-Bacon" parece 6 lanches */] : [])].join('\n');
}
