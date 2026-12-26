// Transforma as linhas da comanda nos bytes que a Bematech MP-4200 TH entende.
// Comandos conforme a biblioteca PyESCPOS, feita sobre o "MP-4200 TH Programmer's Manual" rev. 1.0.
// O modo NÃO é trocado por aqui: mudar a configuração da impressora poderia estragar a impressão do iFood e do B2.
import { quebrar, limpar } from './comanda.js';

export const MODOS = {
  bema: { nome: 'Bematech (ESC/BEMA)', colunas: 48 },
  pos: { nome: 'Epson (ESC/POS)', colunas: 42 },
  texto: { nome: 'Só texto, sem corte', colunas: 40 },
};
const ESC = 0x1b, GS = 0x1d, LF = 0x0a;

// Página de código 850 (Europa ocidental), escolhida com ESC t 2 nos dois modos.
const CP850 = 'ÇüéâäàåçêëèïîìÄÅÉæÆôöòûùÿÖÜø£Ø×ƒáíóúñÑªº¿®¬½¼¡«»░▒▓│┤ÁÂÀ©╣║╗╝¢¥┐└┴┬├─┼ãÃ╚╔╩╦╠═╬¤ðÐÊËÈıÍÎÏ┘┌█▄¦Ì▀ÓßÔÒõÕµþÞÚÛÙýÝ¯´';
const codigo = ch => { const c = ch.codePointAt(0); if (c < 0x80) return c; const i = CP850.indexOf(ch); return i < 0 ? 0x3f : 0x80 + i; };

const estilo = {
  bema: l => [ESC, l.neg ? 0x45 : 0x46, ESC, 0x57, l.largo ? 0x31 : 0x30, ESC, 0x64, l.alto ? 1 : 0, ESC, 0x61, l.centro ? 1 : 0],
  pos: l => [ESC, 0x45, l.neg ? 1 : 0, GS, 0x21, (l.largo ? 0x10 : 0) | (l.alto ? 0x01 : 0), ESC, 0x61, l.centro ? 1 : 0],
  texto: () => [],
};

export function paraBytes(linhas, { modo = 'bema', colunas = MODOS[modo].colunas, acentos = false } = {}) {
  const b = [];
  if (modo !== 'texto') b.push(ESC, 0x40, ESC, 0x74, 2);
  const prontas = linhas.map(l => ({ ...l, txt: limpar(l.txt, acentos) }));
  for (const l of quebrar(prontas, colunas)) {
    b.push(...estilo[modo](l));
    const recuo = modo === 'texto' && l.centro ? Math.max(0, (l.largo ? colunas >> 1 : colunas) - l.txt.length) >> 1 : 0;
    for (const ch of ' '.repeat(recuo) + l.txt) b.push(codigo(ch));
    b.push(LF);
  }
  if (modo !== 'texto') b.push(...estilo[modo]({}));
  b.push(LF, LF, LF, LF, LF);
  if (modo !== 'texto') b.push(ESC, 0x6d); // corte parcial
  return Uint8Array.from(b);
}
