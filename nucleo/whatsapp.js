// Aviso ao cliente pelo WhatsApp do próprio celular de quem atende: monta o número e o texto, e a pessoa toca em enviar.
import { reais } from './util.js';
import { recebido, falta } from './dinheiro.js';

// Número como o WhatsApp espera: 55 + DDD + celular. Sem DDD vale o 65 (Cuiabá). O próprio WhatsApp ainda mostra números sem o 9: ele é posto aqui.
// Na dúvida devolve '': um dígito esquecido ou sobrando não pode virar o celular de um estranho.
export function numeroZap(t) {
  const fim = /\D(\d+)\D*$/.exec(String(t ?? ''))?.[1]; // "90000-000", com um dígito a menos: o último grupo tem 4 dígitos ou mais
  let n = String(t ?? '').replace(/\D/g, '').replace(/^0+/, ''); if (fim && fim.length < 4) return '';
  if ((n.length === 12 || n.length === 13) && n.startsWith('55')) n = n.slice(2);
  if (n.length === 8 || n.length === 9) n = '65' + n;
  if (n.length === 10 && /[6-9]/.test(n[2])) { if (!fim && n.slice(2, 4) === '99') return ''; /* tudo junto e começando com 99: parece faltar um dígito */ n = n.slice(0, 2) + '9' + n.slice(2); }
  return /^[1-9][1-9]9\d{8}$/.test(n) ? '55' + n : '';
}
export const mostraZap = n => /^55\d{11}$/.test(n) ? `(${n.slice(2, 4)}) ${n.slice(4, 9)}-${n.slice(9)}` : '+' + n;
// O número que a Meta manda já vem completo: só pode faltar o 9 depois do DDD. O de fora do Brasil fica como veio.
export const numeroDaMeta = t => String(t ?? '').replace(/\D/g, '').replace(/^55(\d\d)([6-9]\d{7})$/, '55$19$2');

const conta = p => p.pago ? `Total: ${reais(p.total)}, já pago.` : `Total: ${reais(p.total)}${p.pagamento ? ` em ${p.pagamento}` : ''}.${recebido(p) ? ` Já recebemos ${reais(recebido(p))}, faltam ${reais(falta(p))}.` : ''}${p.tipo === 'entrega' && p.pagamento === 'Dinheiro' && p.trocoPara > p.total ? ` Levamos troco para ${reais(p.trocoPara)}.` : ''}`;
export function textoZap(p, loja) {
  const oi = `Oi${p.quem ? ', ' + p.quem : ''}! Aqui é da ${loja}.`, n = `Seu pedido ${p.num}`;
  if (p.situacao === 'pronto') return p.tipo === 'entrega' ? `${oi} ${n} está pronto e já vai sair para entrega.` : `${oi} ${n} está pronto. Pode vir buscar.${p.pago ? '' : ' ' + conta(p)}`;
  if (p.situacao === 'saiu') return `${oi} ${n} saiu para entrega.${p.pago ? '' : ' ' + conta(p)}`;
  if (p.situacao !== 'novo') return '';
  const itens = p.itens.map(i => { const x = [...i.sem.map(s => 'sem ' + s), ...i.mais.map(a => '+ ' + a.nome), i.obs].filter(Boolean).join(', '); return /* sem o número do cardápio: "1x 6 X-Bacon" parece 6 lanches */ `${i.qtd}x ${i.artesanal ? 'Artesanal ' : ''}${i.nome}${x ? ` (${x})` : ''}`; });
  return [`${oi} ${n} foi anotado:`, ...itens, ...(p.taxa ? [`Entrega: ${reais(p.taxa)}`] : []), conta(p), ...(p.tipo === 'entrega' && p.endereco ? [`Vamos entregar em: ${p.endereco}`] : []), 'Se algo estiver errado, responda aqui.'].join('\n');
}
