// Guarda os registros em coleções. Tudo que muda dentro de transacao() vale por inteiro ou não vale.
// Na demonstração fica só na memória; no notebook, o Banco (servidor/banco.js) herda daqui e grava em disco.
export class Memoria {
  constructor() { this.colecoes = new Map(); this.pendente = null; }
  #col(c) { if (!this.colecoes.has(c)) this.colecoes.set(c, new Map()); return this.colecoes.get(c); }
  ler(c, id) {
    const p = this.pendente?.get(c + '\n' + id);
    return p ? p.obj : this.#col(c).get(id) ?? null;
  }
  todos(c) {
    const m = new Map(this.#col(c));
    if (this.pendente) for (const p of this.pendente.values()) if (p.c === c) p.obj ? m.set(p.id, p.obj) : m.delete(p.id);
    return [...m.values()];
  }
  gravar(c, obj) { this.#muda(c, obj.id, obj); return obj; }
  apagar(c, id) { this.#muda(c, id, null); }
  #muda(c, id, obj) {
    if (!this.pendente) throw new Error('Mudança fora de transação');
    this.pendente.set(c + '\n' + id, { c, id, obj });
  }
  transacao(fn) {
    if (this.pendente) return fn();
    this.pendente = new Map();
    try {
      const r = fn(), mudancas = [...this.pendente.values()];
      if (mudancas.length) this.persistir(mudancas);
      for (const { c, id, obj } of mudancas) obj ? this.#col(c).set(id, obj) : this.#col(c).delete(id);
      return r;
    } finally { this.pendente = null; }
  }
  persistir() {}
}
