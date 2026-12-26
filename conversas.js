// Conversas do WhatsApp atendidas pela IA, e o "Ditar ou colar" do balcão. Recebe de app.js as peças da tela.
import { dadosDoPedido } from './nucleo/atendimento.js';
import { hora } from './nucleo/util.js';
import { mostraZap } from './nucleo/whatsapp.js';

const DE = { ia: 'Atendimento automático', cliente: 'Cliente' }, ENVIO = { aguardando: 'enviando', enviando: 'enviando', falhou: 'não chegou', duvida: 'não sei se saiu' };
export function conversas(t) {
  const { $, e, pinta, api, fazer, abre, fecha, recado, erroNa, reais, novoId } = t; let aberta = null, dados = null, texto = '', chaveMsg = '', visto = '', ditado = '';
  // Toca na hora em que alguém é preciso e insiste a cada 20 segundos até uma pessoa cuidar.
  let tocou = 0; const chama = () => { const n = t.est()?.conversas?.filter(c => c.conferir || c.chamou || (c.estado === 'pessoa' && c.pendente && t.agora() - c.em > 60e3)).length ?? 0; if (n && Date.now() - tocou > 19e3) { tocou = Date.now(); t.bipe(); } if (!n) tocou = 0; }; setInterval(chama, 5000);
  const L = () => t.est().conversas ?? [], precisa = c => !!(c.conferir || c.chamou || (c.estado === 'pessoa' && c.pendente)), quem = c => c.nome || (c.telefone && mostraZap(c.telefone)) || 'Cliente sem nome';
  const situacao = c => c.conferir ? ['Pedido para conferir', 'go'] : c.chamou ? [c.chamou, 'alerta'] : c.estado === 'pessoa' ? [c.pendente ? 'Cliente respondeu' : `Com ${c.por || 'uma pessoa'}`, c.pendente ? 'alerta' : ''] : ['IA atendendo', ''];
  const conta = i => { const p = t.prod(i.produto); return p ? i.qtd * (p.preco + i.mais.reduce((s, a) => s + (t.adic(a)?.preco ?? 0), 0)) : 0; };
  const itens = r => `<ul class="lista">${r.itens.map(i => { const p = t.prod(i.produto), x = [...i.sem.map(s => 'sem ' + s), ...i.mais.map(a => '+ ' + (t.adic(a)?.nome ?? '')), i.obs].filter(Boolean).join(', '); return `<li><b>${i.qtd}x</b> ${e(p ? (p.artesanal ? 'Artesanal ' : '') + p.nome : 'Fora do cardápio')}${x ? `<small>${e(x)}</small>` : ''}</li>`; }).join('')}</ul>`;
  function conferir(c) {
    // O que o cliente escreveu depois do "sim", e preço que mudou, aparecem antes do botão.
    const r = c.conferir.rascunho, soma = r.itens.reduce((s, i) => s + conta(i), 0), ent = r.tipo === 'entrega';
    return `<div class="conf"><h3>O cliente confirmou este pedido</h3>${itens(r)}<p>${e(r.quem)}, ${ent ? 'entrega em ' + e(r.endereco) : 'vai retirar'}. ${e(r.pagamento)}${r.troco ? ', troco para ' + reais(r.troco) : ''}.</p><p><b>${reais(soma + (r.taxa ?? 0))}</b>${ent ? (r.taxa == null ? ' mais a taxa de entrega, que falta pôr' : `, com ${reais(r.taxa)} de entrega`) : ''}</p>${c.chamou ? `<p class="sem">${e(c.chamou)}.</p>` : ''}${c.depois ? `<p class="sem">Depois de confirmar, o cliente escreveu: "${e(c.depois)}"</p>` : ''}${soma !== r.lanches ? `<p class="sem">O preço mudou: o cliente confirmou ${reais(r.lanches + (r.taxa ?? 0))}. Avise.</p>` : ''}
      <div class="tg">${r.taxa == null ? '' : `<button class="go" data-a="aceitaIA" data-id="${e(c.id)}">Mandar para a chapa</button>`}<button class="${r.taxa == null ? 'go' : ''}" data-a="mudaIA" data-id="${e(c.id)}">${r.taxa == null ? 'Pôr a taxa e mandar' : 'Mudar antes'}</button><button data-a="recusaIA" data-id="${e(c.id)}">Não dá para fazer</button></div></div>`;
  }
  function desenha() {
    const C = [...L()].sort((a, b) => precisa(b) - precisa(a) || b.em - a.em), o = C.map(c => c.id + !!c.conferir).join(); if (o !== ordem) { if (ordem) mexeu = performance.now(); ordem = o; }
    pinta($('conversas'), `<div class="row sp"><h2>Conversas</h2>${api.demo?.cliente ? '<button data-a="simulaZap">Simular um cliente</button>' : ''}</div><p style="margin-top:8px;max-width:65ch">${api.demo ? 'Aqui a conversa é de exemplo, com respostas prontas. No sistema de verdade quem responde é a IA, nos dois números da loja.' : 'A IA atende os dois números. O que precisa de gente fica em cima.'}</p>
      <div class="convs">${C.map(c => { const [s, k] = situacao(c); return `<div class="conv ${precisa(c) ? 'quer' : ''}"><button class="abre" data-a="conversa" data-id="${e(c.id)}"><span class="row sp"><b>${e(quem(c))}</b><small>${hora(c.em)}</small></span><span class="fim">${c.fim ? (c.fim.de === 'cliente' ? '' : 'Loja: ') + e(c.fim.texto) : ''}</span><span class="sit ${k}">${e(s)}</span>${c.pedido ? ` <span class="sit">Pedido ${c.pedido}</span>` : ''}</button>${c.conferir ? conferir(c) : ''}</div>`; }).join('') || '<p style="padding:24px 0">Nenhuma conversa nas últimas 24 horas.</p>'}</div>
      <p class="mut" style="margin-top:16px;font-size:14px">As conversas somem 24 horas depois da última mensagem. O pedido continua guardado.</p>`);
  }
  // A conversa abre numa janela em três partes: chegar mensagem nova não apaga o que está sendo digitado.
  async function abrir(id) {
    if (aberta !== id) { texto = ''; chaveMsg = novoId(); } aberta = id; dados = null; visto = '';
    abre('<div id="cv-topo" class="cvt"></div><div class="dc" id="cv-msgs"><p class="mut">Abrindo…</p></div><div class="df" id="cv-pe"></div>', 'conversa'); await ler(); $('cv-msgs')?.scrollTo(0, 1e6);
  }
  async function ler() { const id = aberta; let d; try { d = await api.conversa(id); } catch (x) { if (aberta === id) { fecha(); recado(x.message); } return; } if (aberta !== id || !$('cv-msgs')) return; dados = d; mostra(); }
  function mostra() {
    const c = dados, el = $('cv-msgs'), fim = el.scrollHeight - el.scrollTop - el.clientHeight < 80, r = c.rascunho?.itens.length ? c.rascunho : null; visto = L().find(x => x.id === c.id)?.n ?? '';
    pinta($('cv-topo'), `<h2>${e(quem(c))}</h2><p class="mut">${c.telefone ? mostraZap(c.telefone) : 'Sem telefone'}, falou com ${e(c.loja)}</p>${c.chamou ? `<p class="sem">${e(c.chamou)}</p>` : ''}<div class="row">${c.estado === 'ia' ? '<span class="sit">IA atendendo</span><button data-a="assume">Eu atendo</button>' : `<span class="sit">Com ${e(c.por || 'uma pessoa')}</span><button data-a="devolve">Devolver para a IA</button>`}</div>`);
    pinta(el, c.msgs.map(m => `<div class="msg ${m.de === 'cliente' ? 'dele' : 'nossa'}"><small>${e(m.de === 'pessoa' ? m.quem || 'Equipe' : DE[m.de])}, ${hora(m.dita ?? m.em)}${ENVIO[m.envio] ? `, <b>${ENVIO[m.envio]}</b>` : ''}</small><p>${e(m.texto)}</p></div>`).join('') + (r && !c.conferir ? `<div class="conf"><h3>Pedido até aqui</h3>${itens(r)}<button data-a="usaRascunho">Terminar em Pedir</button></div>` : '') + (c.conferir ? conferir(c) : '') + '<p id="err" class="erro" role="alert"></p>');
    pinta($('cv-pe'), `<button data-a="fecha">Voltar</button>${c.aberta ? '<form id="f-conversa" class="cvf"><input id="cv-texto" maxlength="1000" placeholder="Responder você mesmo" aria-label="Sua resposta" autocomplete="off" enterkeyhint="send"><button class="go">Enviar</button></form>' : '<p class="mut">Passaram 24 horas. Só dá para responder quando ele escrever de novo.</p>'}`); if ($('cv-texto') && $('cv-texto').value !== texto) $('cv-texto').value = texto;
    if (fim) el.scrollTop = 1e6;
  }
  const deId = id => L().find(c => c.id === id) ?? dados;
  // Leva o que a IA anotou para a sacola, para conferir ou completar com calma.
  function paraSacola(c, r, id) { if (t.temPedido()) return recado('Termine ou limpe o pedido que já está aberto em Pedir.'); aberta = null; t.poeNaSacola({ ...(id && { id }), conversa: c.id, itens: r.itens, canal: 'WhatsApp', tipo: r.tipo || 'retirada', quem: r.quem || c.nome, endereco: r.endereco, telefone: c.telefone ? mostraZap(c.telefone) : '', taxa: r.taxa ? (r.taxa / 100).toFixed(2).replace('.', ',') : '', pagamento: r.pagamento, pago: false, troco: r.troco ? String(r.troco / 100) : '' }, r.tipo === 'entrega' && r.taxa == null ? ['Ponha a taxa de entrega.'] : []); }

  let ordem = '', mexeu = 0; const firme = fn => b => b.closest('.convs') && performance.now() - mexeu < 350 ? undefined : fn(b);
  const acoes = {
    conversa: firme(b => abrir(b.dataset.id)), assume: async () => { if (await fazer('assumirConversa', { id: aberta }, 'err')) { recado('A conversa é sua. A IA parou de responder.'); await ler(); } }, devolve: async () => { if (await fazer('devolverConversa', { id: aberta }, 'err')) await ler(); },
    aceitaIA: firme(async b => { const c = deId(b.dataset.id), r = await fazer('criarPedido', dadosDoPedido(c, c.conferir.rascunho.taxa ?? 0, c.conferir.rascunho.itens.reduce((s, i) => s + conta(i), 0)), t.janela() === 'conversa' ? 'err' : undefined); if (r) { recado(`Pedido ${r.num} foi para a chapa, e o cliente foi avisado.`); if (t.janela() === 'conversa') await ler(); } }),
    mudaIA: firme(b => { const c = deId(b.dataset.id); paraSacola(c, c.conferir.rascunho, c.conferir.id); }), usaRascunho: async () => { const c = dados; if (t.temPedido()) return paraSacola(c, c.rascunho); if (await fazer('assumirConversa', { id: c.id }, 'err')) paraSacola(c, c.rascunho); },
    recusaIA: firme(async b => { const c = deId(b.dataset.id); if (await fazer('recusarPedidoIA', { id: c.id, pedido: c.conferir.id })) { await abrir(c.id); recado('Agora explique ao cliente. A IA parou de responder.'); $('cv-texto')?.focus(); } }),
    simulaZap: () => { api.demo.cliente(); recado('Um cliente está escrevendo. Acompanhe.'); },
    escrever: () => { abre(`<form id="f-ditado"><div class="dc"><h2>Ditar ou colar o pedido</h2><p style="margin:8px 0 12px">Fale pelo microfone do teclado, digite do seu jeito ou cole a mensagem do cliente. O sistema monta o pedido e você confere.</p><textarea id="dt-texto" rows="6" maxlength="4000" aria-label="Pedido" placeholder="2 x-bacon sem tomate, 1 coca lata, mesa 4, vai pagar no pix">${e(ditado)}</textarea><p id="err" class="erro" role="alert"></p></div><div class="df"><button type="button" data-a="fecha">Voltar</button><button class="go" id="dt-vai">Montar pedido</button></div></form>`, 'ditado'); $('dt-texto').focus(); },
  };
  async function mandou(f) {
    if (f.id === 'f-conversa') { const v = $('cv-texto').value.trim(); if (!v) return; if (await fazer('escreverConversa', { id: aberta, texto: v, msg: chaveMsg }, 'err')) { if (texto.trim() === v) texto = ''; chaveMsg = novoId(); await ler(); $('cv-msgs')?.scrollTo(0, 1e6); $('cv-texto')?.focus(); } else if (t.erro() === 'jaentrou') { const m = $('err')?.textContent; chaveMsg = novoId(); await ler(); erroNa('err', m); } }
    if (f.id === 'f-ditado') {
      if (!ditado.trim()) return erroNa('err', 'Escreva ou dite o pedido.'); $('dt-vai').textContent = 'Lendo…'; const foi = ditado; let r;
      try { r = await api.lerPedido(foi); } catch (x) { if ($('dt-vai')) { $('dt-vai').textContent = 'Montar pedido'; erroNa('err', x.message); } return; }
      if (t.janela() !== 'ditado') return recado('Você saiu antes de o pedido ficar pronto. Abra de novo para usar o texto.');
      const avisos = [r.aviso, ...r.duvidas, r.sobrou.length && `Não entendi: ${r.sobrou.join(', ')}.`].filter(Boolean); if (!r.itens.length && !r.quem && !r.endereco) { $('dt-vai').textContent = 'Montar pedido'; return erroNa('err', ['Não achei nenhum lanche nesse texto.', ...avisos].join(' ')); }
      const { itens: I, quem: q, tipo, endereco, telefone, pagamento, troco } = r; ditado = '';
      t.poeNaSacola({ itens: I, ...(tipo && { tipo, pago: tipo !== 'entrega' }), ...(q && { quem: q }), ...(endereco && { endereco }), ...(telefone && { telefone }), ...(pagamento && { pagamento, pago: false }), ...(troco && { troco }) }, avisos, true);
    }
  }
  return { desenha, acoes, mandou, digitou(el) { if (el.id === 'cv-texto') texto = el.value; if (el.id === 'dt-texto') ditado = el.value; }, conta: () => L().filter(precisa).length,
    chegou() { chama(); if (t.janela() !== 'conversa') { aberta = null; return; } const c = L().find(x => x.id === aberta); if (c && dados && (c.n !== visto || c.estado !== dados.estado || c.chamou !== dados.chamou || c.conferir?.id !== dados.conferir?.id)) ler(); } };
}

// Bloco de Ajustes, só para o dono.
export function blocoAtendimento(est, { e, reais, demo }) {
  const a = est.atendimento, g = est.ligacoes, dolar = c => 'US$ ' + (c / 100).toFixed(2).replace('.', ','), li = (n, s, ok) => `<p class="li"><span>${n}<small class="${ok ? '' : 'sem'}">${s}</small></span></p>`, marca = (id, v, t) => `<label class="marca"><input type="checkbox" data-atende="${id}" ${v ? 'checked' : ''}>${t}</label>`;
  return `<div class="bloco"><h3>Atendimento com IA</h3>${demo ? '<p style="margin:8px 0">Na demonstração as respostas são prontas. Com as contas criadas, a IA atende de verdade.</p>' : `${g?.ia ? li('IA', g.ia.falha ? e(g.ia.falha) : `Ligada. Hoje: ${g.ia.vezes} ${g.ia.vezes === 1 ? 'resposta' : 'respostas'}, ${dolar(g.ia.gasto)}`, !g.ia.falha) : li('IA', 'Falta a chave. Até lá, "Ditar ou colar" funciona pelas regras do sistema', false)}
    ${g?.whatsapp ? g.whatsapp.numeros.map((n, i) => li(n.numero ? 'WhatsApp ' + e(n.numero) : `WhatsApp ${i + 1}`, e(g.whatsapp.falha || n.falha) || 'Ligado', !(g.whatsapp.falha || n.falha))).join('') : li('WhatsApp', `Ainda não ligado. Falta: ${e((g?.falta ?? []).join(', '))}`, false)}${g?.ia && g?.whatsapp ? '' : '<p class="mut" style="margin:8px 0">No notebook, feche o sistema e abra "CHAVES DA IA E DO WHATSAPP". O passo a passo está no arquivo CONTAS.</p>'}`}
    ${marca('ligada', a.ligada, 'A IA responde os clientes')}${marca('direto', a.direto, 'Pedido confirmado vai direto para a chapa, sem alguém conferir')}${marca('avisar', a.avisar, 'Avisar o cliente quando ficar pronto ou sair para entrega')}
    <label>Taxa para bairro fora da lista. Vazio: alguém da equipe põe a taxa<input data-atende="taxa" id="at-taxa" inputmode="decimal" value="${a.taxa == null ? '' : e(reais(a.taxa).slice(3))}" autocomplete="off"></label>
    <label>O que a IA precisa saber: horário, endereço, chave Pix, promoção, onde entrega<textarea data-atende="recados" id="at-recados" rows="5" maxlength="2000" placeholder="A IA só afirma o que estiver escrito aqui e no cardápio.">${e(a.recados)}</textarea></label>
    <label>Limite de gasto da IA por dia, em dólar<input data-atende="teto" id="at-teto" inputmode="decimal" value="${(a.teto / 100).toFixed(2).replace('.', ',')}" autocomplete="off"></label></div>`;
}
