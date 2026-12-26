// Compras, custo de cada lanche, perdas e o que costuma sair no dia da semana. Tudo em porções, e dinheiro em centavos.
import { Aviso, diaDeTrabalho, reais } from './util.js';
import { consumo, itensDeEstoque } from './receita.js';

export const MOTIVOS = ['Queimou', 'Errou o pedido', 'Caiu', 'Venceu', 'Sobrou', 'Cortesia'];
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'], H = 3600e3;
export const nomeDoDia = dia => SEMANA[new Date(dia + 'T12:00:00Z').getUTCDay()];
const identificado = v => { if (typeof v !== 'string' || !/^[\w-]{6,64}$/.test(v)) throw new Aviso('Toque de novo: a página estava desatualizada.'); return v; };
const inteiro = (v, min, max, erro) => { if (!Number.isInteger(v) || v < min || v > max) throw new Aviso(erro); return v; };

// Quanto custa o que foi gasto. Se falta o preço de algum ingrediente, diz quais: conta pela metade engana.
export function custoDe(b, gasto) {
  let soma = 0; const falta = [];
  for (const [k, n] of Object.entries(gasto)) { const e = b.ler('estoque', k); e?.rende > 0 && e.paguei != null ? soma += n * e.paguei / e.rende : falta.push(k); }
  return { custo: Math.round(soma), falta };
}
export const custoDoLanche = (b, p) => custoDe(b, consumo(p, { qtd: 1, sem: [], mais: [] }));

// Média do que saiu nos últimos 4 dias iguais a este (as últimas 4 sextas, por exemplo) em que houve venda.
export function costumaSair(b, agora) {
  const hoje = diaDeTrabalho(agora), base = Date.parse(hoje + 'T12:00:00Z'), dias = new Set([1, 2, 3, 4].map(n => new Date(base - n * 7 * 24 * H).toISOString().slice(0, 10))), abriu = new Set(), soma = {};
  for (const p of b.todos('pedidos')) if (dias.has(p.dia) && p.situacao !== 'cancelado') { abriu.add(p.dia); for (const [k, n] of Object.entries(p.gasto)) soma[k] = (soma[k] ?? 0) + n; }
  return { dia: nomeDoDia(hoje), vezes: abriu.size, media: Object.fromEntries(Object.entries(soma).map(([k, n]) => [k, Math.ceil(n / abriu.size)])) };
}
export const perdasDoDia = (b, dia) => b.todos('perdas').filter(p => p.dia === dia).sort((a, c) => a.em - c.em);
const mexe = (b, gasto, sinal) => { for (const [k, n] of Object.entries(gasto)) { const e = b.ler('estoque', k); if (e?.qtd != null) b.gravar('estoque', { ...e, qtd: e.qtd + sinal * n }); } };

export const COMANDOS_CUSTOS = {
  // Uma compra só: soma no estoque, guarda o preço para o custo dos lanches e, se quiser, lança o gasto do dia.
  comprei: { quem: ['dono'], faz(b, d, u, agora) {
    const item = itensDeEstoque(b.todos('produtos'), b.todos('adicionais')).find(i => i.id === d.item); if (!item) throw new Aviso('Item não encontrado.');
    const id = identificado(d.id), e = { min: null, qtd: null, ...b.ler('estoque', item.id), ...item }, igual = JSON.stringify([d.paguei, d.rende, !!d.somar, !!d.gasto, !!d.gaveta]), ja = e.compras?.find(c => c.id === id);
    if (ja && ja.igual !== igual) throw new Aviso(`A compra anterior já tinha entrado: ${reais(ja.paguei)}, ${ja.rende} porções. Confira o estoque antes de anotar outra.`, 'jaentrou'); if (ja) return e; // o celular mandou de novo
    e.paguei = inteiro(d.paguei, 1, 10_000_000, 'Confira quanto pagou.'); e.rende = inteiro(d.rende, 1, 100_000, 'Diga quantas porções rende.'); delete e.compra; e.compras = [...(e.compras ?? []), { id, igual, paguei: e.paguei, rende: e.rende }].slice(-10); e.compradoEm = agora;
    if (d.somar) e.qtd = Math.max(0, e.qtd ?? 0) + e.rende;
    if (d.gasto) b.gravar('gastos', { id, em: agora, dia: diaDeTrabalho(agora), oque: item.nome, valor: e.paguei, gaveta: !!d.gaveta, quem: u.nome });
    return b.gravar('estoque', e);
  } },
  registrarPerda: { quem: ['dono', 'atendente', 'chapa'], faz(b, d, u, agora) {
    const id = identificado(d.id), ja = b.ler('perdas', id); if (ja) return ja; if (!MOTIVOS.includes(d.motivo)) throw new Aviso('Escolha o motivo.');
    const qtd = inteiro(d.qtd, 1, 500, 'Confira a quantidade.'), p = d.produto && b.ler('produtos', String(d.produto)), i = !p && itensDeEstoque(b.todos('produtos'), b.todos('adicionais')).find(x => x.id === d.item);
    if (!p && !i) throw new Aviso('Escolha o que se perdeu.'); const gasto = p ? consumo(p, { qtd, sem: [], mais: [] }) : { [i.id]: qtd }, c = custoDe(b, gasto); mexe(b, gasto, -1);
    return b.gravar('perdas', { id, em: agora, dia: diaDeTrabalho(agora), nome: p ? (p.artesanal ? 'Artesanal ' : '') + p.nome : i.nome, qtd, motivo: d.motivo, gasto, custo: c.falta.length ? null : c.custo, quem: u.nome });
  } },
  desfazerPerda: { quem: ['dono', 'atendente', 'chapa'], faz(b, d, u) { const p = b.ler('perdas', String(d.id)); if (!p) return; if (u.funcao !== 'dono' && p.quem !== u.nome) throw new Aviso('Só quem anotou ou o dono desfaz.'); mexe(b, p.gasto, +1); b.apagar('perdas', p.id); } },
};
// Números na tela virada para o cliente. Só o número: nome e pedido não aparecem.
export function painel(b, agora = Date.now()) {
  const dia = diaDeTrabalho(agora), L = b.todos('pedidos').filter(p => p.dia === dia && p.tipo !== 'entrega'), quando = p => p.historico.at(-1).em;
  return { loja: b.ler('config', 'loja').nome, preparando: L.filter(p => p.situacao === 'novo').sort((a, c) => a.em - c.em).map(p => p.num), prontos: L.filter(p => p.situacao === 'pronto').sort((a, c) => quando(c) - quando(a)).map(p => p.num) };
}
