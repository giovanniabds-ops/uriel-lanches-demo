// Compras, custo e perdas. Recebe de app.js as peças da tela.
import { MOTIVOS } from './nucleo/custos.js';
import { itensDeEstoque } from './nucleo/receita.js';
import { centavos, semAcento } from './nucleo/util.js';

export function compras(t) {
  const { $, e, pinta, abre, fecha, fazer, recado, erroNa, reais, novoId } = t, est = () => t.est(); let perda = null; const semana = () => est().costuma;
  // Quanto comprar: o que costuma sair neste dia da semana, com folga de 10%, menos o que tem. Nunca abaixo do mínimo.
  const falta = i => i.qtd == null ? 0 : Math.max(0, Math.ceil((i.costuma ?? 0) * 1.1) - i.qtd, i.falta ? Math.max(1, (i.min ?? 0) - i.qtd) : 0);
  const lista = () => est().estoque.filter(i => falta(i) > 0);
  function desenha() {
    const E = est().estoque, F = lista(), s = semana(), P = est().perdas ?? [], soma = P.reduce((x, p) => x + (p.custo ?? 0), 0);
    pinta($('compras'), `<h2>Compras</h2><p style="margin-top:8px;max-width:65ch">Diga quanto tem e o mínimo. Cada lanche vendido desconta sozinho. ${s.vezes ? `A lista olha ${s.vezes === 1 ? 'a última vez' : 'as últimas ' + s.vezes + ' vezes'} em que abriu no mesmo dia da semana (${s.dia}).` : 'Depois de uma semana de uso, a lista também olha o que costuma sair no dia.'}</p>
      <div class="falta"><div class="row sp"><h3>Comprar agora</h3>${F.length ? '<button class="go" data-a="copiaLista">Copiar lista</button>' : ''}</div>${F.map(i => `<div class="li"><span>${e(i.nome)}<small>${i.qtd > 0 ? (i.qtd === 1 ? 'resta 1' : 'restam ' + i.qtd) : 'acabou'}${i.costuma ? `, costuma sair ${i.costuma}` : ''}</small></span><b>${falta(i)} ou mais</b><button data-a="comprei" data-id="${i.id}">Comprei</button></div>`).join('') || '<p class="mut" style="margin-top:6px">Nada para comprar.</p>'}</div>
      <div class="st mut"><span>Item, em porções</span><span>Saiu 24h</span><span>Tem</span><span>Mínimo</span></div>${E.map(i => `<div class="st"><button class="nome" data-a="comprei" data-id="${i.id}">${e(i.nome)}<small>${i.rende ? `${reais(Math.round(i.paguei / i.rende))} cada` : 'sem preço'}</small></button><b>${i.saiu}</b><input inputmode="numeric" id="t-${i.id}" data-estoque="${i.id}" data-c="qtd" value="${i.qtd == null ? '' : Math.max(0, i.qtd)}" aria-label="Tem ${e(i.nome)}"><input inputmode="numeric" id="m-${i.id}" data-estoque="${i.id}" data-c="min" value="${i.min ?? ''}" aria-label="Mínimo ${e(i.nome)}"></div>`).join('')}
      <div class="bloco"><div class="row sp"><h3>Perdas de hoje</h3><button data-a="perda">Anotar perda</button></div>${P.map(p => `<div class="li"><span>${p.qtd}x ${e(p.nome)}<small>${e(p.motivo)}, por ${e(p.quem)}</small></span>${p.custo == null ? '' : `<b class="num">${reais(p.custo)}</b>`}<button data-a="desfazPerda" data-id="${e(p.id)}">Desfazer</button></div>`).join('') || '<p class="mut" style="margin-top:8px">Nada anotado.</p>'}${soma ? `<p style="margin-top:8px">Custou <b>${reais(soma)}</b>${P.some(p => p.custo == null) ? ', sem contar itens ainda sem preço' : ''}.</p>` : ''}</div>`);
  }
  const compra = i => abre(`<form id="f-comprei" data-item="${i.id}" data-novo="${novoId()}"><div class="dc"><h2>Comprei ${e(i.nome)}</h2><p style="margin-top:6px">${i.rende ? `Da última vez: ${reais(i.paguei)} para ${i.rende} porções.` : 'Com o preço de cada ingrediente, o Cardápio mostra quanto sobra em cada lanche.'}</p><label>Paguei no total<input id="cp-paguei" inputmode="decimal" placeholder="0,00" autocomplete="off"></label><label>Dá para quantas porções?<input id="cp-rende" inputmode="numeric" value="${i.rende ?? ''}" autocomplete="off"></label><label class="marca"><input type="checkbox" id="cp-somar" checked>Somar no que tem</label><label class="marca"><input type="checkbox" id="cp-gasto" checked>Lançar no Caixa como gasto</label><label class="marca"><input type="checkbox" id="cp-gaveta">Saiu do dinheiro da gaveta</label><p id="err" class="erro" role="alert"></p></div><div class="df"><button type="button" data-a="fecha">Voltar</button><button class="go">Salvar</button></div></form>`);
  function telaPerda() {
    if (!perda.nome) { abre(`<div class="dc"><h2>O que se perdeu?</h2><input id="pd-busca" type="search" placeholder="Lanche ou ingrediente" aria-label="Buscar" autocomplete="off" style="margin-top:12px"><div id="pd-lista"></div></div><div class="df"><button data-a="fecha">Voltar</button></div>`, 'perda1'); return opcoes(); }
    abre(`<div class="dc"><h2>${e(perda.nome)}</h2><div class="row" style="margin:14px 0"><div class="q"><button data-a="pdMenos" aria-label="Menos">−</button><b>${perda.qtd}</b><button data-a="pdMais" aria-label="Mais">+</button></div></div><h3>Por quê?</h3><div class="tg">${MOTIVOS.map(m => `<button data-a="pdMotivo" data-k="${m}">${m}</button>`).join('')}</div><p id="err" class="erro" role="alert"></p></div><div class="df"><button data-a="perda">Voltar</button></div>`, 'perda2');
  }
  function opcoes() {
    const N = s => semAcento(s).toLowerCase(), q = N($('pd-busca').value.trim()), L = est().produtos.filter(p => p.ativo).map(p => ({ k: 'produto', id: p.id, nome: (p.artesanal ? 'Artesanal ' : '') + p.nome })), I = itensDeEstoque(est().produtos.filter(p => p.ativo && !p.bebida), est().adicionais).map(i => ({ k: 'item', id: i.id, nome: i.nome, solto: true })), T = [...L, ...I].filter(x => N(x.nome).includes(q)).slice(0, 40);
    pinta($('pd-lista'), T.map(x => `<button class="escolhe" data-a="pdEscolhe" data-k="${x.k}" data-id="${e(x.id)}">${e(x.nome)}${x.solto ? '<small>só o ingrediente</small>' : ''}</button>`).join('') || '<p style="padding:18px 0">Nada com esse nome.</p>');
  }
  const acoes = {
    comprei: b => compra(est().estoque.find(i => i.id === b.dataset.id)), perda: () => { perda = { id: novoId(), qtd: 1 }; telaPerda(); },
    pdEscolhe: b => { perda = { ...perda, [b.dataset.k]: b.dataset.id, nome: b.firstChild.textContent }; telaPerda(); }, pdMais: () => { perda.qtd = Math.min(500, perda.qtd + 1); telaPerda(); }, pdMenos: () => { perda.qtd = Math.max(1, perda.qtd - 1); telaPerda(); },
    pdMotivo: async b => { const { nome, ...d } = perda; if (await fazer('registrarPerda', { ...d, motivo: b.dataset.k }, 'err')) { fecha(); recado(`Perda anotada: ${d.qtd}x ${nome}.`); } }, desfazPerda: b => fazer('desfazerPerda', { id: b.dataset.id }),
    copiaLista: b => t.copia(b, 'Lista de compras ' + est().loja.nome + '\n' + lista().map(i => `- ${i.nome}: ${falta(i)} ou mais (tem ${Math.max(0, i.qtd)})`).join('\n')),
  };
  async function mandou(f) {
    const v = centavos($('cp-paguei').value), r = $('cp-rende').value.trim(); if (!v) return erroNa('err', 'Confira quanto pagou.'); if (!/^[1-9]\d*$/.test(r)) return erroNa('err', 'Diga quantas porções rende, em número inteiro.');
    if (await fazer('comprei', { id: f.dataset.novo, item: f.dataset.item, paguei: v, rende: +r, somar: $('cp-somar').checked, gasto: $('cp-gasto').checked, gaveta: $('cp-gaveta').checked }, 'err')) { fecha(); recado('Compra anotada.'); } else if (t.erro() === 'jaentrou') f.dataset.novo = novoId();
  }
  return { desenha, acoes, mandou, digitou(el) { if (el.id === 'pd-busca') opcoes(); } };
}
// No Cardápio do dono: quanto custa e quanto sobra de cada lanche.
export const sobra = (p, reais) => p.custo == null ? '' : p.faltaCusto ? `, falta o preço de ${p.faltaCusto} ${p.faltaCusto === 1 ? 'ingrediente' : 'ingredientes'}` : `, custa ${reais(p.custo)}, sobra ${reais(p.preco - p.custo)} (${Math.round((p.preco - p.custo) / p.preco * 100)}%)`;
