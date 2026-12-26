// Conferência do que chega nos comandos. Usado pelas regras do pedido (nucleo.js) e do dinheiro (dinheiro.js).
import { Aviso } from './util.js';

export const texto = (v, max, nome, obrigatorio) => {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  if (obrigatorio && !s) throw new Aviso(obrigatorio);
  if (s.length > max) throw new Aviso(`${nome}: use até ${max} letras.`);
  return s;
};
export const inteiro = (v, min, max, erro) => { if (!Number.isInteger(v) || v < min || v > max) throw new Aviso(erro); return v; };
export const um = (v, lista, erro) => { if (!lista.includes(v)) throw new Aviso(erro); return v; };
export const achar = (b, c, id, erro) => b.ler(c, String(id)) ?? (() => { throw new Aviso(erro); })();
export const id = v => { if (typeof v !== 'string' || !/^[\w-]{6,64}$/.test(v)) throw new Aviso('Pedido sem identificação. Atualize a página.'); return v; };
export const proximo = (b, qual) => b.gravar('contador', { id: qual, n: (b.ler('contador', qual)?.n ?? 0) + 1 }).n;
