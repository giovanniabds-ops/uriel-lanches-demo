import { chave, semAcento } from './util.js';
// As receitas saem do texto do cardápio. É aproximação: falta validar com o Danilo.
export const ingredientes = descricao => descricao
  ? descricao.split(/, | e /).map(t => { const m = t.match(/^(\d+) (?:fatias de )?(.*)$/); return m ? { nome: m[2], qtd: +m[1] } : { nome: t, qtd: 1 }; }).filter(i => i.nome.trim())
  : [];

const IGUAIS = {
  'hamburgueres': 'Hambúrguer', 'hamburgueres caseiro': 'Hambúrguer caseiro', 'hamburgueres caseiros': 'Hambúrguer caseiro', 'salsichas': 'Salsicha', 'ovos': 'Ovo',
  'calabresa fatiada': 'Calabresa', 'file': 'Filé de carne', 'frango': 'Filé de frango', 'milho verde': 'Milho',
  'cebola fresca': 'Cebola', 'cheddar cremoso': 'Cheddar',
};
export const nomeEstoque = t => IGUAIS[semAcento(t).toLowerCase()] ?? t[0].toUpperCase() + t.slice(1);

// Quanto um item do pedido gasta de cada coisa: { 'hamburguer-caseiro': 2, ... }
export function consumo(produto, item) {
  const g = {}, soma = (nome, n) => { const k = chave(nomeEstoque(nome)); g[k] = (g[k] ?? 0) + n * item.qtd; };
  if (produto.bebida) soma(produto.nome, 1);
  for (const i of ingredientes(produto.descricao)) if (!item.sem.includes(i.nome)) soma(i.nome, i.qtd);
  for (const a of item.mais) soma(a.nome, 1);
  return g;
}
// Lista de tudo que o cardápio usa, para a tela de compras.
export function itensDeEstoque(produtos, adicionais) {
  const nomes = new Map(), junta = n => { n = nomeEstoque(n); nomes.set(chave(n), n); };
  for (const p of produtos) p.bebida ? junta(p.nome) : ingredientes(p.descricao).forEach(i => junta(i.nome));
  adicionais.forEach(a => junta(a.nome));
  return [...nomes].map(([id, nome]) => ({ id, nome }));
}
