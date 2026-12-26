// Aviso ao cliente pelo WhatsApp do próprio celular de quem atende: monta o número e o texto, e a pessoa toca em enviar.
import { reais } from './util.js';
import { nomeItem } from './comanda.js';

// Número como o WhatsApp espera: 55 + DDD + número. Sem DDD vale o 65 (Cuiabá). Celular antigo, sem o 9, ganha o 9. Devolve '' se não servir.
export function numeroZap(t) {
  let n = String(t ?? '').replace(/\D/g, '').replace(/^0+/, '');
  if ((n.length === 12 || n.length === 13) && n.startsWith('55')) n = n.slice(2);
  if (n.length === 8 || n.length === 9) n = '65' + n;
  if (n.length === 10 && /[6-9]/.test(n[2])) n = n.slice(0, 2) + '9' + n.slice(2);
  return /^[1-9][1-9](9\d{8}|[2-5]\d{7})$/.test(n) ? '55' + n : '';
}

const conta = p => p.pago ? `Total: ${reais(p.total)}, já pago.` : `Total: ${reais(p.total)}${p.pagamento ? ` em ${p.pagamento}` : ''}.${p.trocoPara ? ` Levamos troco para ${reais(p.trocoPara)}.` : ''}`;
export function textoZap(p, loja) {
  const oi = `Oi${p.quem ? ', ' + p.quem : ''}! Aqui é da ${loja}.`, n = `Seu pedido ${p.num}`;
  if (p.situacao === 'pronto') return p.tipo === 'entrega' ? `${oi} ${n} está pronto e já vai sair para entrega.` : `${oi} ${n} está pronto. Pode vir buscar.${p.pago ? '' : ' ' + conta(p)}`;
  if (p.situacao === 'saiu') return `${oi} ${n} saiu para entrega.${p.pago ? '' : ' ' + conta(p)}`;
  if (p.situacao !== 'novo') return '';
  const itens = p.itens.map(i => { const x = [...i.sem.map(s => 'sem ' + s), ...i.mais.map(a => '+ ' + a.nome), i.obs].filter(Boolean).join(', '); return `${i.qtd}x ${nomeItem(i)}${x ? ` (${x})` : ''}`; });
  return [`${oi} ${n} foi anotado:`, ...itens, ...(p.taxa ? [`Entrega: ${reais(p.taxa)}`] : []), conta(p), ...(p.tipo === 'entrega' && p.endereco ? [`Vamos entregar em: ${p.endereco}`] : []), 'Se algo estiver errado, responda aqui.'].join('\n');
}
