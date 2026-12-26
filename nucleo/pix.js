// Pix com o valor: monta o "copia e cola" (BR Code estático, padrão EMV do Banco Central). Não fala com banco nenhum: não sabe se o Pix caiu.
import { semAcento } from './util.js';

export const TIPOS_DE_CHAVE = { telefone: 'Celular', cpf: 'CPF', cnpj: 'CNPJ', email: 'E-mail', aleatoria: 'Chave aleatória' };

const digitos = (s, pesos) => pesos.map((_, n) => { const p = pesos[n], r = [...s.slice(0, p.length)].reduce((t, c, i) => t + (c.charCodeAt(0) - 48) * p[i], 0) % 11; return r < 2 ? 0 : 11 - r; }).join('');
const desce = (de, n, volta) => Array.from({ length: n }, (_, i) => { const p = de - i; return volta && p < 2 ? p + 8 : p; });
const repetido = s => /^(.)\1+$/.test(s);
// Deixa a chave como o banco espera, ou devolve '' se ela não existe. Quem cadastra diz o tipo: 11 números podem ser CPF ou celular.
export function limparChave(tipo, chave) {
  const t = String(chave ?? '').trim(), n = t.replace(/\D/g, '');
  if (tipo === 'telefone') { const c = n.length === 13 && n.startsWith('55') ? n.slice(2) : n; return /^[1-9][1-9]9\d{8}$/.test(c) ? '+55' + c : ''; }
  if (tipo === 'cpf') return n.length === 11 && !repetido(n) && digitos(n, [desce(10, 9), desce(11, 10)]) === n.slice(9) ? n : '';
  if (tipo === 'cnpj') { const c = t.toUpperCase().replace(/[^0-9A-Z]/g, ''); return /^[0-9A-Z]{12}\d\d$/.test(c) && !repetido(c) && digitos(c, [desce(5, 12, true), desce(6, 13, true)]) === c.slice(12) ? c : ''; } // desde 2026 o CNPJ pode ter letras
  if (tipo === 'email') return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(t) && /^[\x21-\x7e]{5,77}$/.test(t) ? t.toLowerCase() : '';
  if (tipo === 'aleatoria') return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(t) ? t.toLowerCase() : '';
  return '';
}

// CRC16-CCITT-FALSE: polinômio 0x1021, começando em 0xFFFF.
export function crc16(s) {
  let c = 0xffff;
  for (let i = 0; i < s.length; i++) { c ^= s.charCodeAt(i) << 8; for (let k = 0; k < 8; k++) c = (c & 0x8000 ? (c << 1) ^ 0x1021 : c << 1) & 0xffff; }
  return c.toString(16).toUpperCase().padStart(4, '0');
}
export const paraPix = (s, max) => semAcento(s ?? '').replace(/[^\x20-\x7e]/g, '').replace(/\s+/g, ' ').trim().slice(0, max).trim();
const campo = (n, v) => n + String(v.length).padStart(2, '0') + v;
export function copiaECola({ chave, nome, cidade }, valor) {
  const s = '000201' + campo('26', campo('00', 'br.gov.bcb.pix') + campo('01', chave)) + '52040000' + '5303986'
    + (valor ? campo('54', `${Math.floor(valor / 100)}.${String(valor % 100).padStart(2, '0')}`) : '')
    + '5802BR' + campo('59', paraPix(nome, 25)) + campo('60', paraPix(cidade, 15)) + campo('62', campo('05', '***')) + '6304';
  return s + crc16(s);
}
