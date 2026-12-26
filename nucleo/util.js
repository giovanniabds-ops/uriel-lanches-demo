// Erro que pode ser mostrado para quem está usando.
export class Aviso extends Error { constructor(m, codigo = 'aviso') { super(m); this.codigo = codigo; } }

const FUSO = 'America/Cuiaba';
const dataF = new Intl.DateTimeFormat('en-CA', { timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit' });
const horaF = new Intl.DateTimeFormat('pt-BR', { timeZone: FUSO, hour: '2-digit', minute: '2-digit', hour12: false });

// O dia de trabalho vira às 6h da manhã: quem vende à 0h30 ainda está no movimento da noite.
export const diaDeTrabalho = t => dataF.format(new Date(t - 6 * 3600e3));
export const hora = t => horaF.format(new Date(t));
export const data = t => dataF.format(new Date(t)).split('-').reverse().join('/');
export const diaBr = d => d.split('-').reverse().join('/');

export const reais = c => (c < 0 ? '-' : '') + 'R$ ' + (Math.abs(c) / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+,)/g, '.');
// "1.234,56", "1234.56", "12" -> centavos inteiros. Devolve null se não for um valor.
export function centavos(s) {
  s = String(s ?? '').replace(/[R$\s]/g, '');
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
  const [a, b = ''] = s.split('.');
  return +a * 100 + +b.padEnd(2, '0');
}
export const semAcento = s => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
export const chave = s => semAcento(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
