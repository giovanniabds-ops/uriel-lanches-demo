import { linhasDoPedido, linhasDeTeste } from './comanda.js';
import { paraBytes, MODOS } from './bytes.js';

// Leva os trabalhos gravados no banco até a impressora, um por vez e na ordem.
//   aguardando -> enviando -> no_windows -> feito
// Se faltar papel ou energia, o trabalho espera em "aguardando". Se a dúvida for "saiu ou não saiu?",
// vai para "conferir" e uma pessoa decide: o sistema nunca imprime de novo por conta própria.
const VELHO = 3 * 3600e3, PARADO = 10e3, DEMORA = 20e3;
export class FilaDeImpressao {
  constructor(banco, impressora, avisar = () => {}) { this.b = banco; this.imp = impressora; this.avisar = avisar; this.situacao = null; this.rodando = false; }

  iniciar() {
    this.#orfaos('O sistema fechou no meio da impressão');
    this.relogio = setInterval(() => this.rodar(), 500);
    this.rodar();
  }
  parar() { clearInterval(this.relogio); }
  #muda(t, m) { const n = { ...t, ...m }; this.b.transacao(() => this.b.gravar('trabalhos', n)); this.avisar(); return n; }
  // Saiu ou não saiu? Uma pessoa responde. Se o pedido já foi cancelado, não há o que perguntar.
  #duvida(t, motivo) {
    const cancelado = t.tipo !== 'cancelamento' && t.pedido && this.b.ler('pedidos', t.pedido)?.situacao === 'cancelado';
    return this.#muda(t, { semResposta: 0, ...(cancelado ? { estado: 'desistiu', motivo: 'Pedido cancelado' } : { estado: 'conferir', motivo }) });
  }
  // O envio começa e termina na mesma chamada. Se sobrou algum "enviando", parou no meio: não dá para saber se saiu.
  #orfaos(motivo) { for (const t of this.b.todos('trabalhos')) if (t.estado === 'enviando') this.#duvida(t, motivo); }
  #situacao(ok, motivo) { if (this.situacao?.ok !== ok || this.situacao?.motivo !== motivo) { this.situacao = { ok, motivo }; this.avisar(); } return ok; }

  rodar(agora = Date.now()) {
    if (this.rodando) return; this.rodando = true;
    try { this.#orfaos('O sistema tropeçou no meio da impressão'); this.#acompanhar(agora); this.#enviar(agora); }
    catch (e) { console.error('Fila de impressão:', e); this.#situacao(false, 'O sistema não conseguiu gravar. Veja se o disco do notebook está cheio'); } finally { this.rodando = false; }
  }
  #acompanhar(agora) {
    for (const t of this.b.todos('trabalhos').filter(t => t.estado === 'no_windows')) {
      const s = this.imp.estadoTrabalho(t.impressora, t.trabalho, t.titulo);
      if (s.situacao === 'saiu') {
        // Sumiu da fila do Windows. Se estava com problema ou parada atrás de outra, pode ter sido apagada em vez de impressa.
        const suspeito = !s.certo && (t.visto === 'erro' || (t.visto === 'na_fila' && Math.abs(agora - t.enviadoEm) > PARADO) || (t.visto === 'imprimindo' && Math.abs(agora - t.vistoEm) > DEMORA));
        suspeito ? this.#duvida(t, 'Sumiu da fila do Windows' + (t.motivo ? ` depois de: ${t.motivo}` : '')) : this.#muda(t, { estado: 'feito', motivo: '' });
      }
      else if (s.consultado === false) { // o Windows não respondeu sobre este papel: insiste por um minuto e depois pergunta
        if (!t.semResposta) this.#muda(t, { semResposta: agora });
        else if (Math.abs(agora - t.semResposta) > 60e3) this.#duvida(t, s.motivo || 'O Windows não informou se saiu');
      } else {
        const m = s.situacao === 'erro' ? s.motivo || 'Parada na fila do Windows' : s.motivo ?? '', visto = m ? 'erro' : s.situacao;
        if (m !== t.motivo || visto !== t.visto || t.semResposta) this.#muda(t, { motivo: m, visto, vistoEm: visto === t.visto ? t.vistoEm : agora, semResposta: 0 });
      }
    }
  }
  #enviar(agora) {
    const cfg = this.b.ler('config', 'loja').impressora;
    const fila = this.b.todos('trabalhos').filter(t => t.estado === 'aguardando').sort((a, c) => a.n - c.n);
    if (!cfg.nome) { this.#situacao(false, 'Falta escolher a impressora em Ajustes'); return; }
    const est = this.imp.estadoImpressora(cfg.nome);
    if (!this.#situacao(est.ok, est.motivo ?? '')) return;
    for (const t of fila) {
      if (t.proxima > agora && t.proxima - agora <= 30e3) return; // mantém a ordem: não passa na frente de quem está esperando (mais que isso é relógio que voltou)
      const p = t.pedido ? this.b.ler('pedidos', t.pedido) : null;
      // A chapa seguiu pela tela enquanto faltava papel: o que já foi embora não vira comanda nova.
      if (t.tipo === 'comanda' && ['saiu', 'entregue', 'cancelado'].includes(p?.situacao)) { this.#muda(t, { estado: 'desistiu', pulou: p.situacao !== 'cancelado', motivo: 'O pedido já tinha saído' }); continue; }
      if (agora - t.em > VELHO) { this.#duvida(t, 'Ficou horas esperando a impressora'); continue; }
      const via = t.tipo === 'comanda' && p?.situacao === 'pronto' ? 'pronto' : t.tipo, { nome: loja, frase } = this.b.ler('config', 'loja');
      const linhas = t.tipo === 'teste' ? linhasDeTeste(agora, { impressora: cfg.nome, modo: MODOS[cfg.modo].nome, loja }) : linhasDoPedido(p, { via, loja, frase });
      const bytes = paraBytes(linhas, cfg), envio = this.#muda(t, { estado: 'enviando', impressora: cfg.nome, titulo: `Uriel Lanches ${t.id}${p ? ` pedido ${p.num}` : ' teste'}`, motivo: '', visto: '', enviadoEm: agora });
      try {
        const { trabalho } = this.imp.enviar(cfg.nome, bytes, envio.titulo);
        this.#muda(envio, { estado: 'no_windows', trabalho });
      } catch (e) {
        if (e.codigo === 'NAO_ENVIADO') { const n = t.tentativas + 1; this.#muda(envio, { estado: 'aguardando', tentativas: n, proxima: agora + Math.min(30, 3 * n) * 1000, motivo: e.message }); }
        else this.#duvida(envio, 'A impressora parou no meio: ' + e.message);
        return;
      }
    }
  }
}
