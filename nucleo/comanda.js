import { reais, hora, data, semAcento } from './util.js';
import { recebido, falta } from './dinheiro.js';

const TIPOS = { mesa: 'Mesa', retirada: 'Retirada', entrega: 'Entrega' };
export const nomeItem = i => [i.artesanal && 'Artesanal', i.numero, i.nome].filter(Boolean).join(' ');

// A comanda é uma lista de linhas. A mesma lista vira papel (bytes.js) e vira a prévia na tela.
// Estilos: neg = negrito, alto = altura dupla, largo = largura dupla, centro = centralizado, risco = linha tracejada.
export function linhasDoPedido(p, { via = 'comanda', loja = 'Uriel Lanches', frase = '' } = {}) {
  const L = [], l = (txt, est = {}) => L.push({ txt, ...est });
  const cab = { reimpressao: '*** REIMPRESSÃO ***', cancelamento: '*** CANCELADO ***', pronto: '*** JÁ ESTÁ PRONTO ***' }[via];
  if (cab) l(cab, { neg: 1, alto: 1, centro: 1 });
  l(loja, { centro: 1 });
  l('PEDIDO ' + p.num, { neg: 1, alto: 1, largo: 1, centro: 1 });
  l(`${p.canal} - ${TIPOS[p.tipo]}`.toUpperCase(), { neg: 1, alto: 1, centro: 1 });
  if (p.quem) l(p.quem, { neg: 1, alto: 1, centro: 1 });
  l(`${data(p.em)} ${hora(p.em)}${p.atendente ? '  ' + p.atendente : ''}`, { centro: 1 });
  l('', { risco: 1 });
  p.itens.forEach((i, k) => {
    if (k) l('');
    l(`${i.qtd}x ${nomeItem(i)}`.toUpperCase(), { neg: 1, alto: 1, recuo: 3 });
    for (const s of i.sem) l(`   >> SEM ${s}`.toUpperCase(), { neg: 1, recuo: 6 });
    for (const a of i.mais) l(`   + ${a.nome}`.toUpperCase(), { neg: 1, recuo: 5 });
    if (i.obs) l(`   OBS: ${i.obs}`, { neg: 1, recuo: 8 });
  });
  l('', { risco: 1 });
  if (via === 'cancelamento') { if (p.motivo) l('Motivo: ' + p.motivo); l('NÃO FAZER', { neg: 1, alto: 1, largo: 1, centro: 1 }); return L; }
  if (p.total == null) return L; // a tela da chapa não recebe valores
  if (p.taxa) { l('Itens ' + reais(p.total - p.taxa)); l('Entrega ' + reais(p.taxa)); }
  l('TOTAL ' + reais(p.total), { neg: 1, alto: 1 });
  if (!p.pago && recebido(p)) l(`JÁ PAGOU ${reais(recebido(p))}, FALTA ${reais(falta(p))}`, { neg: 1 });
  l(p.pago ? 'PAGO: ' + p.pagamento : 'RECEBER DO CLIENTE' + (p.pagamento ? ': ' + p.pagamento : ''), { neg: 1 });
  if (p.trocoPara && !p.pago) l(`TROCO PARA ${reais(p.trocoPara)}: LEVAR ${reais(p.trocoPara - falta(p))}`, { neg: 1 });
  if (p.tipo === 'entrega' && (p.endereco || p.telefone)) {
    l('', { risco: 1 });
    if (p.endereco) l(p.endereco, { neg: 1, alto: 1 });
    if (p.telefone) l('Tel. ' + p.telefone);
  }
  if (frase) { l('', { risco: 1 }); l(frase, { centro: 1 }); }
  return L;
}

export function linhasDeTeste(agora, { impressora = '', modo = '', loja = 'Uriel Lanches' } = {}) {
  return [
    { txt: loja, centro: 1 },
    { txt: 'TESTE', neg: 1, alto: 1, largo: 1, centro: 1 },
    { txt: `${data(agora)} ${hora(agora)}`, centro: 1 },
    { txt: '', risco: 1 },
    { txt: 'LETRA ALTA E FORTE', neg: 1, alto: 1 },
    { txt: 'Letra normal, com o preço R$ 38,00' },
    { txt: 'Acentos: pão, filé, maçã, ação' },
    { txt: '1x ARTESANAL 01 X-BOMBADO CASEIRO', neg: 1, alto: 1, recuo: 3 },
    { txt: '   >> SEM MILHO', neg: 1 },
    { txt: '   + BACON', neg: 1 },
    { txt: '', risco: 1 },
    { txt: `Modo: ${modo}` },
    { txt: impressora },
    { txt: 'Se o título saiu grande e no meio, sem símbolos estranhos, e o papel cortou, este é o modo certo.' },
  ];
}

// Quebra as linhas na largura do papel. Letra larga ocupa duas colunas.
export function quebrar(linhas, colunas) {
  const out = [];
  for (const l of linhas) {
    if (l.risco) { out.push({ ...l, txt: '-'.repeat(colunas) }); continue; }
    const max = l.largo ? colunas >> 1 : colunas, rec = Math.min(l.recuo ?? 0, max >> 1);
    let atual = '', primeira = true;
    const solta = () => { out.push({ ...l, txt: atual }); primeira = false; atual = ' '.repeat(rec); };
    const inicio = l.txt.match(/^ */)[0];
    atual = inicio;
    for (let p of l.txt.trim().split(/\s+/)) {
      const vazio = atual.trim() === '';
      if ((atual + (vazio ? '' : ' ') + p).length <= max) { atual += (vazio ? '' : ' ') + p; continue; }
      if (!vazio) solta();
      while ((atual + p).length > max) { const cabe = max - atual.length; atual += p.slice(0, cabe); p = p.slice(cabe); solta(); }
      atual += p;
    }
    if (atual.trim() || primeira) out.push({ ...l, txt: atual });
  }
  return out;
}
export const textoPuro = (linhas, colunas) => quebrar(linhas, colunas).map(l => {
  const max = l.largo ? colunas >> 1 : colunas;
  return l.centro ? ' '.repeat(Math.max(0, max - l.txt.length) >> 1) + l.txt : l.txt;
}).join('\n');
export const limpar = (s, acentos) => (acentos ? s.normalize('NFC') : semAcento(s)).replace(/[\u2010-\u2015]/g, '-').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\x00-\x1f\x7f]/g, ' ');
